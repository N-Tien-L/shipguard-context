import { describe, expect, it, vi } from 'vitest';
import {
  handleEvaluateReleaseReadiness,
  handleGetIssueContextBundle,
  handleRecordPreflightVerification,
  type ServiceDependencies
} from '../src/core/handlers';
import type {
  JiraClient,
  JiraIssueSnapshot,
  PreflightRecord,
  PreflightStore,
  ReleaseSnapshot
} from '../src/core/types';

function createInMemoryStore(): PreflightStore {
  const pfMap = new Map<string, PreflightRecord[]>();
  const snapMap = new Map<string, ReleaseSnapshot[]>();
  return {
    async getPreflights(issueKey: string) {
      return pfMap.get(issueKey.toUpperCase()) ?? [];
    },
    async appendPreflight(issueKey: string, record: PreflightRecord) {
      const k = issueKey.toUpperCase();
      const updated = [record, ...(pfMap.get(k) ?? [])].slice(0, 10);
      pfMap.set(k, updated);
      return updated;
    },
    async getReleaseSnapshots(projectKey: string, scopeKey: string) {
      return snapMap.get(`${projectKey.toUpperCase()}:${scopeKey}`) ?? [];
    },
    async appendReleaseSnapshot(projectKey: string, scopeKey: string, snapshot: ReleaseSnapshot) {
      const k = `${projectKey.toUpperCase()}:${scopeKey}`;
      const updated = [snapshot, ...(snapMap.get(k) ?? [])].slice(0, 10);
      snapMap.set(k, updated);
      return updated;
    }
  };
}

function makeMockIssue(overrides: Partial<JiraIssueSnapshot> = {}): JiraIssueSnapshot {
  return {
    key: 'PROJ-42',
    summary: 'Add OAuth PKCE validation',
    descriptionText: 'Acceptance Criteria:\n- [ ] Rejects invalid code_verifier with HTTP 400',
    status: 'In Review',
    statusCategory: 'indeterminate',
    priority: 'High',
    issueType: 'Story',
    assignee: 'Linh Pham',
    components: ['auth'],
    fixVersions: ['v2.0'],
    blockers: [],
    remoteLinks: [{ title: 'Auth ADR', url: 'https://acme.atlassian.net/wiki/adr-auth' }],
    relatedOpenBugs: [],
    ...overrides
  };
}

function makeDeps(issues: JiraIssueSnapshot[]): {
  deps: ServiceDependencies;
  addCommentMock: ReturnType<typeof vi.fn>;
} {
  const byKey = new Map(issues.map((i) => [i.key.toUpperCase(), i]));
  const addCommentMock = vi.fn(async () => undefined);
  const jira: JiraClient = {
    async getIssueSnapshot(issueKey: string) {
      const found = byKey.get(issueKey.toUpperCase());
      if (!found) throw new Error(`Issue ${issueKey} not found`);
      return found;
    },
    async searchReleaseIssues(_projectKey: string, fixVersion?: string) {
      if (!fixVersion) return issues;
      return issues.filter((i) => i.fixVersions.includes(fixVersion));
    },
    addIssueComment: addCommentMock,
    async getCurrentActorName() {
      return 'Linh Pham';
    }
  };

  return {
    deps: {
      jira,
      store: createInMemoryStore(),
      now: () => new Date('2026-11-30T10:00:00.000Z')
    },
    addCommentMock
  };
}

describe('ShipGuard Context MCP Tool Handlers', () => {
  it('Tool 1 & 3 bidirectional loop: get-issue-context-bundle -> record-preflight-verification boosts readiness to 100 GO', async () => {
    const { deps, addCommentMock } = makeDeps([makeMockIssue()]);

    // Before pre-flight: In Review without PASS pre-flight => 85 GO (with -15 deduction)
    const before = await handleGetIssueContextBundle({ issueKey: 'proj-42' }, deps);
    expect(before.issue.key).toBe('PROJ-42');
    expect(before.readiness.score).toBe(85);
    expect(before.preflightHistory).toHaveLength(0);
    expect(before.mcpPromptHint).toContain('PROJ-42');

    // IDE agent writes back PASS verification + posts Jira comment
    const recorded = await handleRecordPreflightVerification(
      {
        issueKey: 'PROJ-42',
        status: 'pass',
        summary: 'Vitest 18/18 passed; PKCE negative test cases added; zero lint issues.',
        postComment: true
      },
      deps
    );
    expect(recorded.recorded.status).toBe('PASS');
    expect(recorded.recorded.actor).toBe('Linh Pham');
    expect(recorded.recorded.source).toBe('mcp-agent');
    expect(recorded.recorded.commentPosted).toBe(true);
    expect(recorded.updatedReadiness.score).toBe(100);
    expect(recorded.updatedReadiness.verdict).toBe('GO');
    expect(addCommentMock).toHaveBeenCalledTimes(1);

    // Subsequent bundle read reflects persisted KVS history
    const after = await handleGetIssueContextBundle({ issueKey: 'PROJ-42' }, deps);
    expect(after.readiness.score).toBe(100);
    expect(after.preflightHistory).toHaveLength(1);
  });

  it('Tool 2: evaluate-release-readiness aggregates FixVersion, sorts riskiest first, and tracks delta across snapshots', async () => {
    const blockerIssue = makeMockIssue({
      key: 'PROJ-10',
      summary: 'DB migration blocked',
      status: 'In Progress',
      blockers: [
        { key: 'PROJ-9', summary: 'DBA approval', status: 'To Do', statusCategory: 'new', resolved: false }
      ]
    });
    const cleanIssue = makeMockIssue({
      key: 'PROJ-11',
      summary: 'Feature flag toggle',
      status: 'In Progress'
    });
    const { deps } = makeDeps([cleanIssue, blockerIssue]);

    const run1 = await handleEvaluateReleaseReadiness(
      { projectKey: 'PROJ', fixVersion: 'v2.0' },
      deps
    );
    expect(run1.issueCount).toBe(2);
    expect(run1.verdict).toBe('BLOCKED');
    expect(run1.unresolvedBlockerTotal).toBe(1);
    expect(run1.issues[0].key).toBe('PROJ-10'); // Riskiest issue first!
    expect(run1.previousScoreDelta).toBeNull();

    // Second evaluation stores delta cleanly
    const run2 = await handleEvaluateReleaseReadiness(
      { projectKey: 'PROJ', fixVersion: 'v2.0' },
      deps
    );
    expect(run2.previousScoreDelta).toBe(0);
  });

  it('handles empty release gracefully without throwing', async () => {
    const { deps } = makeDeps([makeMockIssue({ fixVersions: ['v1.0'] })]);
    const res = await handleEvaluateReleaseReadiness(
      { projectKey: 'PROJ', fixVersion: 'v9.9' },
      deps
    );
    expect(res.issueCount).toBe(0);
    expect(res.verdict).toBe('CAUTION');
    expect(res.issues).toEqual([]);
  });

  it('enforces strict input validation on issueKey, projectKey, status, and summary', async () => {
    const { deps } = makeDeps([makeMockIssue()]);

    await expect(handleGetIssueContextBundle({ issueKey: 'bad key; DROP' }, deps)).rejects.toThrow(
      /Invalid issueKey/
    );
    await expect(
      handleEvaluateReleaseReadiness({ projectKey: '123-BAD' }, deps)
    ).rejects.toThrow(/Invalid projectKey/);
    await expect(
      handleRecordPreflightVerification(
        { issueKey: 'PROJ-42', status: 'UNKNOWN', summary: 'Some test output' },
        deps
      )
    ).rejects.toThrow(/Must be PASS, WARN, or FAIL/);
    await expect(
      handleRecordPreflightVerification(
        { issueKey: 'PROJ-42', status: 'PASS', summary: 'ok' },
        deps
      )
    ).rejects.toThrow(/at least 3 characters/);
  });

  it('caps pre-flight history at 10 records per issue to stay within Forge KVS Free Tier', async () => {
    const { deps } = makeDeps([makeMockIssue()]);
    for (let i = 1; i <= 12; i += 1) {
      await handleRecordPreflightVerification(
        { issueKey: 'PROJ-42', status: 'PASS', summary: `Run #${i} verified green.` },
        deps
      );
    }
    const bundle = await handleGetIssueContextBundle({ issueKey: 'PROJ-42' }, deps);
    expect(bundle.preflightHistory).toHaveLength(10);
    expect(bundle.preflightHistory[0].summary).toContain('Run #12');
  });
});
