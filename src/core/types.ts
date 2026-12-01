export type PreflightStatus = 'PASS' | 'WARN' | 'FAIL';
export type ReadinessVerdict = 'GO' | 'CAUTION' | 'BLOCKED';

export interface LinkedBlocker {
  key: string;
  summary: string;
  status: string;
  statusCategory: string;
  resolved: boolean;
}

export interface RelatedOpenBug {
  key: string;
  summary: string;
  priority: string;
  status: string;
  components: string[];
}

export interface RemoteSpecLink {
  title: string;
  url: string;
}

export interface JiraIssueSnapshot {
  key: string;
  summary: string;
  descriptionText: string;
  status: string;
  statusCategory: string;
  priority: string;
  issueType: string;
  assignee: string | null;
  components: string[];
  fixVersions: string[];
  blockers: LinkedBlocker[];
  remoteLinks: RemoteSpecLink[];
  relatedOpenBugs: RelatedOpenBug[];
  updatedAt?: string;
}

export interface PreflightRecord {
  id: string;
  issueKey: string;
  timestamp: string;
  actor: string;
  status: PreflightStatus;
  summary: string;
  source: 'mcp-agent' | 'jira-panel';
  commentPosted: boolean;
}

export interface ReadinessDeduction {
  code:
    | 'UNRESOLVED_BLOCKER'
    | 'HIGH_PRIORITY_MISSING_SPEC'
    | 'MISSING_ACCEPTANCE_CRITERIA'
    | 'MISSING_PREFLIGHT_FOR_REVIEW'
    | 'PREFLIGHT_FAILED'
    | 'UNASSIGNED_ISSUE'
    | 'COMPONENT_OPEN_CRITICAL_BUG';
  points: number;
  severity: 'critical' | 'warning' | 'info';
  reason: string;
}

export interface ReadinessChecklistItem {
  id: string;
  label: string;
  passed: boolean;
  detail: string;
}

export interface IssueReadinessResult {
  issueKey: string;
  score: number;
  verdict: ReadinessVerdict;
  hasAcceptanceCriteria: boolean;
  hasSpecLink: boolean;
  unresolvedBlockerCount: number;
  latestPreflight: PreflightRecord | null;
  deductions: ReadinessDeduction[];
  checklist: ReadinessChecklistItem[];
}

export interface IssueContextBundle {
  issue: {
    key: string;
    summary: string;
    status: string;
    priority: string;
    issueType: string;
    assignee: string | null;
    components: string[];
    fixVersions: string[];
    description: string;
  };
  readiness: IssueReadinessResult;
  unresolvedBlockers: LinkedBlocker[];
  relatedOpenBugs: RelatedOpenBug[];
  remoteLinks: RemoteSpecLink[];
  preflightHistory: PreflightRecord[];
  mcpPromptHint: string;
}

export interface ReleaseIssueSummary {
  key: string;
  summary: string;
  status: string;
  priority: string;
  assignee: string | null;
  score: number;
  verdict: ReadinessVerdict;
  unresolvedBlockerCount: number;
  hasAcceptanceCriteria: boolean;
  latestPreflightStatus: PreflightStatus | 'NONE';
  topRisk: string | null;
}

export interface ReleaseReadinessResult {
  projectKey: string;
  scopeLabel: string;
  evaluatedAt: string;
  issueCount: number;
  averageScore: number;
  verdict: ReadinessVerdict;
  blockedCount: number;
  cautionCount: number;
  goCount: number;
  unresolvedBlockerTotal: number;
  failedPreflightCount: number;
  previousScoreDelta: number | null;
  issues: ReleaseIssueSummary[];
}

export interface ReleaseSnapshot {
  timestamp: string;
  scopeLabel: string;
  averageScore: number;
  verdict: ReadinessVerdict;
  issueCount: number;
}

export interface JiraClient {
  getIssueSnapshot(issueKey: string): Promise<JiraIssueSnapshot>;
  searchReleaseIssues(projectKey: string, fixVersion?: string): Promise<JiraIssueSnapshot[]>;
  addIssueComment(issueKey: string, bodyText: string): Promise<void>;
  getCurrentActorName(): Promise<string>;
}

export interface PreflightStore {
  getPreflights(issueKey: string): Promise<PreflightRecord[]>;
  appendPreflight(issueKey: string, record: PreflightRecord): Promise<PreflightRecord[]>;
  getReleaseSnapshots(projectKey: string, scopeKey: string): Promise<ReleaseSnapshot[]>;
  appendReleaseSnapshot(
    projectKey: string,
    scopeKey: string,
    snapshot: ReleaseSnapshot
  ): Promise<ReleaseSnapshot[]>;
}
