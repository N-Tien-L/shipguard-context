import { computeReleaseVerdict, evaluateIssueReadiness } from './scoring';
import type {
  IssueContextBundle,
  JiraClient,
  PreflightRecord,
  PreflightStatus,
  PreflightStore,
  ReleaseIssueSummary,
  ReleaseReadinessResult
} from './types';

const ISSUE_KEY_REGEX = /^[A-Z][A-Z0-9_]{0,19}-\d{1,8}$/;
const PROJECT_KEY_REGEX = /^[A-Z][A-Z0-9_]{0,19}$/;
const VALID_STATUSES = new Set<PreflightStatus>(['PASS', 'WARN', 'FAIL']);

export interface ServiceDependencies {
  jira: JiraClient;
  store: PreflightStore;
  now?: () => Date;
}

export function validateIssueKey(raw: unknown): string {
  const key = String(raw ?? '').trim().toUpperCase();
  if (!ISSUE_KEY_REGEX.test(key)) {
    throw new Error(
      `Invalid issueKey "${String(raw ?? '')}". Expected format like PROJ-42.`
    );
  }
  return key;
}

export function validateProjectKey(raw: unknown): string {
  const key = String(raw ?? '').trim().toUpperCase();
  if (!PROJECT_KEY_REGEX.test(key)) {
    throw new Error(
      `Invalid projectKey "${String(raw ?? '')}". Expected uppercase key like PROJ.`
    );
  }
  return key;
}

export function validatePreflightStatus(raw: unknown): PreflightStatus {
  const status = String(raw ?? '').trim().toUpperCase() as PreflightStatus;
  if (!VALID_STATUSES.has(status)) {
    throw new Error(
      `Invalid verification status "${String(raw ?? '')}". Must be PASS, WARN, or FAIL.`
    );
  }
  return status;
}

export function validateSummary(raw: unknown): string {
  const summary = String(raw ?? '').trim();
  if (summary.length < 3) {
    throw new Error('Verification summary must be at least 3 characters.');
  }
  if (summary.length > 2000) {
    return `${summary.slice(0, 1997)}...`;
  }
  return summary;
}

export function buildMcpPromptHint(issueKey: string): string {
  return `Use ShipGuard Context MCP: call get-issue-context-bundle for ${issueKey}, verify my local changes/tests against the acceptance criteria, then call record-preflight-verification for ${issueKey}.`;
}

export async function handleGetIssueContextBundle(
  payload: { issueKey?: unknown },
  deps: ServiceDependencies
): Promise<IssueContextBundle> {
  const issueKey = validateIssueKey(payload?.issueKey);
  const [issue, preflightHistory] = await Promise.all([
    deps.jira.getIssueSnapshot(issueKey),
    deps.store.getPreflights(issueKey)
  ]);

  const readiness = evaluateIssueReadiness(issue, preflightHistory);
  const unresolvedBlockers = issue.blockers.filter((b) => !b.resolved);

  return {
    issue: {
      key: issue.key,
      summary: issue.summary,
      status: issue.status,
      priority: issue.priority,
      issueType: issue.issueType,
      assignee: issue.assignee,
      components: issue.components,
      fixVersions: issue.fixVersions,
      description: issue.descriptionText
    },
    readiness,
    unresolvedBlockers,
    relatedOpenBugs: issue.relatedOpenBugs,
    remoteLinks: issue.remoteLinks,
    preflightHistory,
    mcpPromptHint: buildMcpPromptHint(issue.key)
  };
}

export async function handleEvaluateReleaseReadiness(
  payload: { projectKey?: unknown; fixVersion?: unknown },
  deps: ServiceDependencies
): Promise<ReleaseReadinessResult> {
  const projectKey = validateProjectKey(payload?.projectKey);
  const fixVersionRaw = String(payload?.fixVersion ?? '').trim();
  const fixVersion = fixVersionRaw.length > 0 ? fixVersionRaw : undefined;
  const scopeLabel = fixVersion ? `FixVersion: ${fixVersion}` : 'Active Sprint / Open Work';
  const scopeKey = fixVersion ? `fv_${fixVersion}` : 'active_sprint';
  const nowIso = (deps.now ? deps.now() : new Date()).toISOString();

  const issues = await deps.jira.searchReleaseIssues(projectKey, fixVersion);
  const previousSnapshots = await deps.store.getReleaseSnapshots(projectKey, scopeKey);
  const prevScore = previousSnapshots.length > 0 ? previousSnapshots[0].averageScore : null;

  if (issues.length === 0) {
    return {
      projectKey,
      scopeLabel,
      evaluatedAt: nowIso,
      issueCount: 0,
      averageScore: 100,
      verdict: 'CAUTION',
      blockedCount: 0,
      cautionCount: 0,
      goCount: 0,
      unresolvedBlockerTotal: 0,
      failedPreflightCount: 0,
      previousScoreDelta: null,
      issues: []
    };
  }

  const preflightLists = await Promise.all(
    issues.map((iss) => deps.store.getPreflights(iss.key))
  );

  let scoreSum = 0;
  let blockedCount = 0;
  let cautionCount = 0;
  let goCount = 0;
  let unresolvedBlockerTotal = 0;
  let failedPreflightCount = 0;

  const evaluatedIssues: ReleaseIssueSummary[] = issues.map((iss, idx) => {
    const res = evaluateIssueReadiness(iss, preflightLists[idx]);
    scoreSum += res.score;
    unresolvedBlockerTotal += res.unresolvedBlockerCount;
    if (res.latestPreflight?.status === 'FAIL') {
      failedPreflightCount += 1;
    }
    if (res.verdict === 'BLOCKED') blockedCount += 1;
    else if (res.verdict === 'CAUTION') cautionCount += 1;
    else goCount += 1;

    return {
      key: iss.key,
      summary: iss.summary,
      status: iss.status,
      priority: iss.priority,
      assignee: iss.assignee,
      score: res.score,
      verdict: res.verdict,
      unresolvedBlockerCount: res.unresolvedBlockerCount,
      hasAcceptanceCriteria: res.hasAcceptanceCriteria,
      latestPreflightStatus: res.latestPreflight ? res.latestPreflight.status : 'NONE',
      topRisk: res.deductions.length > 0 ? res.deductions[0].reason : null
    };
  });

  // Sort riskiest issues first so Tech Leads / AI agents see blockers immediately
  evaluatedIssues.sort((a, b) => a.score - b.score);

  const averageScore = Math.round(scoreSum / issues.length);
  const verdict = computeReleaseVerdict(
    averageScore,
    unresolvedBlockerTotal,
    failedPreflightCount
  );

  await deps.store.appendReleaseSnapshot(projectKey, scopeKey, {
    timestamp: nowIso,
    scopeLabel,
    averageScore,
    verdict,
    issueCount: issues.length
  });

  return {
    projectKey,
    scopeLabel,
    evaluatedAt: nowIso,
    issueCount: issues.length,
    averageScore,
    verdict,
    blockedCount,
    cautionCount,
    goCount,
    unresolvedBlockerTotal,
    failedPreflightCount,
    previousScoreDelta: prevScore !== null ? averageScore - prevScore : null,
    issues: evaluatedIssues
  };
}

export async function handleRecordPreflightVerification(
  payload: {
    issueKey?: unknown;
    status?: unknown;
    summary?: unknown;
    postComment?: unknown;
    source?: 'mcp-agent' | 'jira-panel';
  },
  deps: ServiceDependencies
): Promise<{
  recorded: PreflightRecord;
  updatedReadiness: IssueContextBundle['readiness'];
  historyCount: number;
}> {
  const issueKey = validateIssueKey(payload?.issueKey);
  const status = validatePreflightStatus(payload?.status);
  const summary = validateSummary(payload?.summary);
  const postComment = Boolean(payload?.postComment);
  const source = payload?.source === 'jira-panel' ? 'jira-panel' : 'mcp-agent';

  const now = deps.now ? deps.now() : new Date();
  const [issue, actor] = await Promise.all([
    deps.jira.getIssueSnapshot(issueKey),
    deps.jira.getCurrentActorName()
  ]);

  if (postComment) {
    const commentLine = `[ShipGuard Pre-flight: ${status}] (${actor} via ${source})\n${summary}`;
    await deps.jira.addIssueComment(issueKey, commentLine);
  }

  const record: PreflightRecord = {
    id: `pf_${now.getTime()}`,
    issueKey,
    timestamp: now.toISOString(),
    actor,
    status,
    summary,
    source,
    commentPosted: postComment
  };

  const history = await deps.store.appendPreflight(issueKey, record);
  const updatedReadiness = evaluateIssueReadiness(issue, history);

  return {
    recorded: record,
    updatedReadiness,
    historyCount: history.length
  };
}
