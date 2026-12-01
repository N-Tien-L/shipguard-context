import type {
  IssueReadinessResult,
  JiraIssueSnapshot,
  PreflightRecord,
  ReadinessChecklistItem,
  ReadinessDeduction,
  ReadinessVerdict
} from './types';

const ACCEPTANCE_CRITERIA_PATTERNS: RegExp[] = [
  /\bacceptance\s+criteria\b/i,
  /\bdefinition\s+of\s+done\b/i,
  /\bgiven\b[\s\S]{1,160}\bwhen\b[\s\S]{1,160}\bthen\b/i,
  /(?:^|\n)\s*(?:[-*]|\d+\.)\s*\[\s*[xX ]?\s*\]\s+\S+/,
  /(?:^|\n)\s*AC\s*[:\-]\s*\S+/i
];

const SPEC_URL_PATTERN =
  /https?:\/\/[^\s)]*(?:atlassian\.net\/wiki|confluence|notion\.so|docs\.google\.com|github\.com\/[^\s)]+\/(?:blob|wiki|pull)|adr|rfc|spec|design)/i;

const HIGH_PRIORITIES = new Set(['high', 'highest', 'critical', 'blocker', 'p0', 'p1']);
const REVIEW_OR_DONE_STATUSES = [
  'in review',
  'code review',
  'qa',
  'ready for release',
  'ready to ship',
  'done',
  'resolved',
  'closed'
];

export function detectAcceptanceCriteria(descriptionText: string): boolean {
  const trimmed = (descriptionText || '').trim();
  if (trimmed.length < 15) {
    return false;
  }
  return ACCEPTANCE_CRITERIA_PATTERNS.some((pattern) => pattern.test(trimmed));
}

export function detectSpecOrAdrLink(issue: JiraIssueSnapshot): boolean {
  if (issue.remoteLinks.length > 0) {
    return true;
  }
  return SPEC_URL_PATTERN.test(issue.descriptionText || '');
}

export function isHighPriority(priority: string): boolean {
  return HIGH_PRIORITIES.has((priority || '').trim().toLowerCase());
}

export function isReviewOrDoneStatus(status: string, statusCategory: string): boolean {
  const cat = (statusCategory || '').trim().toLowerCase();
  if (cat === 'done') {
    return true;
  }
  const st = (status || '').trim().toLowerCase();
  return REVIEW_OR_DONE_STATUSES.some((candidate) => st.includes(candidate));
}

export function evaluateIssueReadiness(
  issue: JiraIssueSnapshot,
  preflights: PreflightRecord[]
): IssueReadinessResult {
  let score = 100;
  const deductions: ReadinessDeduction[] = [];

  const unresolvedBlockers = issue.blockers.filter((b) => !b.resolved);
  const hasAcceptanceCriteria = detectAcceptanceCriteria(issue.descriptionText);
  const hasSpecLink = detectSpecOrAdrLink(issue);
  const highPriority = isHighPriority(issue.priority);
  const reviewOrDone = isReviewOrDoneStatus(issue.status, issue.statusCategory);
  const latestPreflight = preflights.length > 0 ? preflights[0] : null;
  const hasPassingPreflight = latestPreflight?.status === 'PASS';
  const hasFailedPreflight = latestPreflight?.status === 'FAIL';
  const hasAssignee = Boolean(issue.assignee && issue.assignee.trim().length > 0);
  const criticalComponentBugs = issue.relatedOpenBugs.filter((bug) =>
    isHighPriority(bug.priority)
  );

  // 1. Unresolved blockers (-35, hard BLOCKED)
  if (unresolvedBlockers.length > 0) {
    const keys = unresolvedBlockers.map((b) => b.key).join(', ');
    score -= 35;
    deductions.push({
      code: 'UNRESOLVED_BLOCKER',
      points: -35,
      severity: 'critical',
      reason: `Blocked by ${unresolvedBlockers.length} unresolved issue(s): ${keys}`
    });
  }

  // 2. High/Highest priority without linked spec/ADR (-20)
  if (highPriority && !hasSpecLink) {
    score -= 20;
    deductions.push({
      code: 'HIGH_PRIORITY_MISSING_SPEC',
      points: -20,
      severity: 'warning',
      reason: `Priority is ${issue.priority} with no linked spec, ADR, or remote documentation.`
    });
  }

  // 3. Missing description or Acceptance Criteria (-15)
  if (!hasAcceptanceCriteria) {
    score -= 15;
    deductions.push({
      code: 'MISSING_ACCEPTANCE_CRITERIA',
      points: -15,
      severity: 'warning',
      reason: 'Description is empty or missing explicit Acceptance Criteria / Given-When-Then / checklist.'
    });
  }

  // 4. Pre-flight verification state
  if (hasFailedPreflight) {
    score -= 25;
    deductions.push({
      code: 'PREFLIGHT_FAILED',
      points: -25,
      severity: 'critical',
      reason: `Latest IDE pre-flight verification FAILED: ${latestPreflight.summary.slice(0, 120)}`
    });
  } else if (reviewOrDone && !hasPassingPreflight) {
    score -= 15;
    deductions.push({
      code: 'MISSING_PREFLIGHT_FOR_REVIEW',
      points: -15,
      severity: 'warning',
      reason: `Status is "${issue.status}" without a PASS pre-flight verification record.`
    });
  }

  // 5. Missing Assignee (-10)
  if (!hasAssignee) {
    score -= 10;
    deductions.push({
      code: 'UNASSIGNED_ISSUE',
      points: -10,
      severity: 'info',
      reason: 'Ticket has no assigned owner.'
    });
  }

  // 6. Open critical/high bug in same component (-10)
  if (criticalComponentBugs.length > 0) {
    const bugKeys = criticalComponentBugs.slice(0, 3).map((b) => b.key).join(', ');
    score -= 10;
    deductions.push({
      code: 'COMPONENT_OPEN_CRITICAL_BUG',
      points: -10,
      severity: 'warning',
      reason: `${criticalComponentBugs.length} open High/Critical bug(s) in same component: ${bugKeys}`
    });
  }

  score = Math.max(0, Math.min(100, score));

  let verdict: ReadinessVerdict;
  if (score < 60 || unresolvedBlockers.length > 0 || hasFailedPreflight) {
    verdict = 'BLOCKED';
  } else if (score >= 80) {
    verdict = 'GO';
  } else {
    verdict = 'CAUTION';
  }

  const checklist: ReadinessChecklistItem[] = [
    {
      id: 'blockers',
      label: 'No Unresolved Blockers',
      passed: unresolvedBlockers.length === 0,
      detail:
        unresolvedBlockers.length === 0
          ? '0 open blockers'
          : `${unresolvedBlockers.length} open: ${unresolvedBlockers.map((b) => b.key).join(', ')}`
    },
    {
      id: 'acceptance-criteria',
      label: 'Acceptance Criteria Present',
      passed: hasAcceptanceCriteria,
      detail: hasAcceptanceCriteria
        ? 'Detected structured AC / checklist'
        : 'Add Acceptance Criteria or Given/When/Then'
    },
    {
      id: 'spec-link',
      label: 'Spec / ADR Context Linked',
      passed: !highPriority || hasSpecLink,
      detail: hasSpecLink
        ? `${issue.remoteLinks.length} remote link(s) or inline spec URL`
        : highPriority
          ? `Required for ${issue.priority} priority`
          : 'Optional for current priority'
    },
    {
      id: 'preflight',
      label: 'IDE Pre-flight Verification',
      passed: hasPassingPreflight || (!reviewOrDone && !hasFailedPreflight),
      detail: latestPreflight
        ? `${latestPreflight.status} by ${latestPreflight.actor}`
        : reviewOrDone
          ? 'Required before shipping'
          : 'Not recorded yet'
    },
    {
      id: 'owner-and-bugs',
      label: 'Owner Assigned & Component Clean',
      passed: hasAssignee && criticalComponentBugs.length === 0,
      detail: [
        hasAssignee ? `Owner: ${issue.assignee}` : 'Unassigned',
        criticalComponentBugs.length === 0
          ? '0 critical component bugs'
          : `${criticalComponentBugs.length} critical bug(s)`
      ].join(' · ')
    }
  ];

  return {
    issueKey: issue.key,
    score,
    verdict,
    hasAcceptanceCriteria,
    hasSpecLink,
    unresolvedBlockerCount: unresolvedBlockers.length,
    latestPreflight,
    deductions,
    checklist
  };
}

export function computeReleaseVerdict(
  averageScore: number,
  unresolvedBlockerTotal: number,
  failedPreflightCount: number
): ReadinessVerdict {
  if (averageScore < 60 || unresolvedBlockerTotal > 0 || failedPreflightCount > 0) {
    return 'BLOCKED';
  }
  if (averageScore >= 80) {
    return 'GO';
  }
  return 'CAUTION';
}
