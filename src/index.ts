import Resolver from '@forge/resolver';
import {
  handleEvaluateReleaseReadiness,
  handleGetIssueContextBundle,
  handleRecordPreflightVerification,
  type ServiceDependencies
} from './core/handlers';
import { createForgeJiraClient } from './core/jiraClient';
import { createForgeKvsStore } from './core/storage';

function getDeps(): ServiceDependencies {
  return {
    jira: createForgeJiraClient(),
    store: createForgeKvsStore()
  };
}

// --- Forge UI Kit 2 Resolver (jira:issuePanel) ---
const resolver = new Resolver();

resolver.define('getIssuePanelData', async ({ context }) => {
  const issueKey = (context as any)?.extension?.issue?.key;
  if (!issueKey) {
    throw new Error('Could not resolve current Jira issue key from Forge context.');
  }
  return handleGetIssueContextBundle({ issueKey }, getDeps());
});

resolver.define('runLocalPreflight', async ({ context, payload }) => {
  const issueKey = (context as any)?.extension?.issue?.key;
  if (!issueKey) {
    throw new Error('Could not resolve current Jira issue key from Forge context.');
  }
  return handleRecordPreflightVerification(
    {
      issueKey,
      status: payload?.status || 'PASS',
      summary:
        payload?.summary ||
        'Manual ShipGuard pre-flight verification recorded directly from Jira Issue Panel.',
      postComment: Boolean(payload?.postComment),
      source: 'jira-panel'
    },
    getDeps()
  );
});

export const uiResolver = resolver.getDefinitions();

// --- Forge rovo:mcp Action Handlers ---
export async function evaluateReleaseReadiness(payload: {
  projectKey: string;
  fixVersion?: string;
}) {
  return handleEvaluateReleaseReadiness(payload, getDeps());
}

export async function getIssueContextBundle(payload: { issueKey: string }) {
  return handleGetIssueContextBundle(payload, getDeps());
}

export async function recordPreflightVerification(payload: {
  issueKey: string;
  status: string;
  summary: string;
  postComment?: boolean;
}) {
  return handleRecordPreflightVerification(
    { ...payload, source: 'mcp-agent' },
    getDeps()
  );
}
