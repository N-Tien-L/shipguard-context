---
name: shipguard-preflight
description: Pull consolidated Jira issue context (acceptance criteria, blockers, open bugs, remote links, and readiness score) before coding, and write structured pre-flight verification results back to Jira before shipping.
allowed-tools: get-issue-context-bundle record-preflight-verification
---

# ShipGuard Pre-flight Workflow

Follow this bidirectional pre-flight loop whenever a developer asks to inspect, verify, or ship a Jira ticket (for example, `PROJ-42`):

## Step 1 — Pull Consolidated Context Before Coding or Merging
1. Call `get-issue-context-bundle` with `issueKey` (e.g., `PROJ-42`).
2. Inspect the returned `readiness` score (`0-100`), `verdict` (`GO`, `CAUTION`, or `BLOCKED`), and `deductions`.
3. Immediately warn the developer if:
   - Any unresolved `is blocked by` issue exists (`-35` pts, automatic `BLOCKED`).
   - Acceptance Criteria are missing (`-15` pts) or the issue is `High`/`Highest` priority without a linked spec/ADR (`-20` pts).
   - Related open P0/P1 bugs share the same component (`-10` pts).

## Step 2 — Run Local Engineering Checks in the IDE
Before recording verification, check the developer's local changes against the Jira acceptance criteria:
- Unit/integration test status (pass/fail + counts)
- Lint / TypeScript typecheck status
- Edge cases or regressions against linked bugs

## Step 3 — Write Verification Proof Back to Jira
1. Call `record-preflight-verification` with:
   - `issueKey`: target Jira issue key
   - `status`: `PASS` (all checks green and AC met), `WARN` (minor gaps or missing docs), or `FAIL` (tests/lint failed or blockers unresolved)
   - `summary`: concise 1-3 sentence engineering summary of tests, lint, diff checks, and remaining risks
   - `postComment`: `true` only if the developer explicitly asks to post a public Jira comment (otherwise `false` to keep the ticket clean and update only the ShipGuard Issue Panel).
2. Report the updated `shipReadinessScore` and `verdict` back to the developer.

## Error Handling
- If `issueKey` is malformed or the user lacks Jira permission, surface the exact error message and ask the user to verify their Jira issue key and site access.
- Never fabricate test results; only mark `PASS` when local verification checks actually succeeded.
