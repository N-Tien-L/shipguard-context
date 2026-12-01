import { describe, expect, it } from 'vitest';
import {
  computeReleaseVerdict,
  detectAcceptanceCriteria,
  detectSpecOrAdrLink,
  evaluateIssueReadiness
} from '../src/core/scoring';
import { extractTextFromAdf } from '../src/core/jiraClient';
import type { JiraIssueSnapshot, PreflightRecord } from '../src/core/types';

function makeIssue(overrides: Partial<JiraIssueSnapshot> = {}): JiraIssueSnapshot {
  return {
    key: 'SHIP-101',
    summary: 'Implement rate-limited webhook retry queue',
    descriptionText:
      'Acceptance Criteria:\n- [x] Retries failed deliveries with exponential backoff\n- [x] Writes dead-letter audit record',
    status: 'In Progress',
    statusCategory: 'indeterminate',
    priority: 'Medium',
    issueType: 'Story',
    assignee: 'Alex Tran',
    components: ['payments-api'],
    fixVersions: ['v1.4.0'],
    blockers: [],
    remoteLinks: [{ title: 'ADR-014 Webhook Retry Spec', url: 'https://example.atlassian.net/wiki/spaces/ENG/pages/123' }],
    relatedOpenBugs: [],
    ...overrides
  };
}

function makePreflight(overrides: Partial<PreflightRecord> = {}): PreflightRecord {
  return {
    id: 'pf_1',
    issueKey: 'SHIP-101',
    timestamp: '2026-11-30T09:00:00.000Z',
    actor: 'Alex Tran',
    status: 'PASS',
    summary: '42/42 unit tests green, ESLint clean.',
    source: 'mcp-agent',
    commentPosted: false,
    ...overrides
  };
}

describe('Deterministic Ship-Readiness Scoring Engine', () => {
  it('scores a clean ticket with AC, assignee, and no blockers as 100 GO', () => {
    const res = evaluateIssueReadiness(makeIssue(), [makePreflight()]);
    expect(res.score).toBe(100);
    expect(res.verdict).toBe('GO');
    expect(res.deductions).toHaveLength(0);
    expect(res.checklist.every((c) => c.passed)).toBe(true);
  });

  it('hard-blocks any ticket with an unresolved blocker (-35 pts, verdict BLOCKED)', () => {
    const issue = makeIssue({
      blockers: [
        {
          key: 'SHIP-99',
          summary: 'Provision Redis TLS cert',
          status: 'In Progress',
          statusCategory: 'indeterminate',
          resolved: false
        }
      ]
    });
    const res = evaluateIssueReadiness(issue, [makePreflight()]);
    expect(res.score).toBe(65);
    expect(res.verdict).toBe('BLOCKED');
    expect(res.unresolvedBlockerCount).toBe(1);
    expect(res.deductions.some((d) => d.code === 'UNRESOLVED_BLOCKER')).toBe(true);
  });

  it('ignores resolved blockers when computing score and verdict', () => {
    const issue = makeIssue({
      blockers: [
        {
          key: 'SHIP-98',
          summary: 'Done dependency',
          status: 'Done',
          statusCategory: 'done',
          resolved: true
        }
      ]
    });
    const res = evaluateIssueReadiness(issue, []);
    expect(res.score).toBe(100);
    expect(res.verdict).toBe('GO');
    expect(res.unresolvedBlockerCount).toBe(0);
  });

  it('penalizes High priority tickets without spec/ADR links (-20) and missing AC (-15)', () => {
    const issue = makeIssue({
      priority: 'Highest',
      descriptionText: 'Quick fix for billing timeout',
      remoteLinks: []
    });
    const res = evaluateIssueReadiness(issue, []);
    expect(res.score).toBe(65);
    expect(res.verdict).toBe('CAUTION');
    expect(res.deductions.map((d) => d.code)).toEqual([
      'HIGH_PRIORITY_MISSING_SPEC',
      'MISSING_ACCEPTANCE_CRITERIA'
    ]);
  });

  it('detects inline spec URLs in description for High priority tickets', () => {
    const issue = makeIssue({
      priority: 'High',
      remoteLinks: [],
      descriptionText:
        'See spec: https://github.com/acme/repo/blob/main/docs/adr-002.md\nGiven a user When they submit Then return 200'
    });
    expect(detectSpecOrAdrLink(issue)).toBe(true);
    expect(detectAcceptanceCriteria(issue.descriptionText)).toBe(true);
    const res = evaluateIssueReadiness(issue, []);
    expect(res.score).toBe(100);
    expect(res.verdict).toBe('GO');
  });

  it('penalizes tickets in Review/Done without a PASS pre-flight (-15)', () => {
    const issue = makeIssue({ status: 'In Review' });
    const resNoPf = evaluateIssueReadiness(issue, []);
    expect(resNoPf.score).toBe(85);
    expect(resNoPf.deductions.some((d) => d.code === 'MISSING_PREFLIGHT_FOR_REVIEW')).toBe(true);

    const resPass = evaluateIssueReadiness(issue, [makePreflight({ status: 'PASS' })]);
    expect(resPass.score).toBe(100);
    expect(resPass.verdict).toBe('GO');
  });

  it('forces BLOCKED verdict when latest pre-flight verification is FAIL (-25)', () => {
    const res = evaluateIssueReadiness(makeIssue(), [
      makePreflight({ status: 'FAIL', summary: '2 integration tests failing on auth refresh.' })
    ]);
    expect(res.score).toBe(75);
    expect(res.verdict).toBe('BLOCKED');
    expect(res.deductions.some((d) => d.code === 'PREFLIGHT_FAILED')).toBe(true);
  });

  it('penalizes unassigned tickets (-10) and open critical component bugs (-10) and clamps floor at 0', () => {
    const worstIssue = makeIssue({
      priority: 'Highest',
      status: 'Ready for Release',
      descriptionText: '',
      assignee: null,
      remoteLinks: [],
      blockers: [
        { key: 'SHIP-1', summary: 'Blocker', status: 'To Do', statusCategory: 'new', resolved: false }
      ],
      relatedOpenBugs: [
        {
          key: 'SHIP-2',
          summary: 'P0 crash in payments',
          priority: 'Highest',
          status: 'Open',
          components: ['payments-api']
        }
      ]
    });
    const res = evaluateIssueReadiness(worstIssue, [makePreflight({ status: 'FAIL' })]);
    // 100 - 35 - 20 - 15 - 25 - 10 - 10 = -15 -> clamped to 0
    expect(res.score).toBe(0);
    expect(res.verdict).toBe('BLOCKED');
    expect(res.deductions).toHaveLength(6);
  });

  it('converts Jira ADF task lists and inline cards cleanly into text for AC detection', () => {
    const adf = {
      type: 'doc',
      version: 1,
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'Spec: ' },
            { type: 'inlineCard', attrs: { url: 'https://team.atlassian.net/wiki/spaces/ENG/pages/9' } }
          ]
        },
        {
          type: 'taskList',
          content: [
            {
              type: 'taskItem',
              attrs: { state: 'TODO' },
              content: [{ type: 'text', text: 'Handle 429 rate limits gracefully' }]
            }
          ]
        }
      ]
    };
    const text = extractTextFromAdf(adf);
    expect(text).toContain('https://team.atlassian.net/wiki/spaces/ENG/pages/9');
    expect(text).toContain('- [ ] Handle 429 rate limits gracefully');
    expect(detectAcceptanceCriteria(text)).toBe(true);
  });

  it('computes release verdicts strictly per GO / CAUTION / BLOCKED thresholds', () => {
    expect(computeReleaseVerdict(88, 0, 0)).toBe('GO');
    expect(computeReleaseVerdict(74, 0, 0)).toBe('CAUTION');
    expect(computeReleaseVerdict(95, 1, 0)).toBe('BLOCKED');
    expect(computeReleaseVerdict(90, 0, 1)).toBe('BLOCKED');
    expect(computeReleaseVerdict(55, 0, 0)).toBe('BLOCKED');
  });
});
