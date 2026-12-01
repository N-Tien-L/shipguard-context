import React, { useEffect, useState } from 'react';
import ForgeReconciler, {
  Badge,
  Box,
  Button,
  ButtonGroup,
  CodeBlock,
  Heading,
  Inline,
  Lozenge,
  SectionMessage,
  Spinner,
  Stack,
  Text,
  Textfield
} from '@forge/react';
import { invoke } from '@forge/bridge';
import type { IssueContextBundle, PreflightStatus, ReadinessVerdict } from '../core/types';

function verdictAppearance(verdict: ReadinessVerdict): 'success' | 'moved' | 'removed' {
  if (verdict === 'GO') return 'success';
  if (verdict === 'CAUTION') return 'moved';
  return 'removed';
}

function preflightAppearance(status: PreflightStatus): 'success' | 'moved' | 'removed' {
  if (status === 'PASS') return 'success';
  if (status === 'WARN') return 'moved';
  return 'removed';
}

const IssuePanelApp = () => {
  const [bundle, setBundle] = useState<IssueContextBundle | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string>('Local unit tests + typecheck passed; AC verified.');
  const [showMcpPrompt, setShowMcpPrompt] = useState<boolean>(false);
  const [flashMsg, setFlashMsg] = useState<string | null>(null);

  const loadData = async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await invoke<IssueContextBundle>('getIssuePanelData');
      setBundle(data as IssueContextBundle);
    } catch (err: any) {
      setError(err?.message || 'Failed to load ShipGuard Context for this issue.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  const handleLocalPreflight = async (status: PreflightStatus) => {
    setSubmitting(true);
    setError(null);
    setFlashMsg(null);
    try {
      await invoke('runLocalPreflight', {
        status,
        summary: note.trim() || `Pre-flight check recorded as ${status} from Jira Issue Panel.`,
        postComment: false
      });
      setFlashMsg(`Recorded pre-flight ${status} into Forge KVS and recalculated readiness score.`);
      await loadData();
    } catch (err: any) {
      setError(err?.message || 'Failed to record pre-flight verification.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading && !bundle) {
    return (
      <Box padding="space.200">
        <Inline space="space.100" alignBlock="center">
          <Spinner size="medium" />
          <Text>Evaluating Jira release readiness context...</Text>
        </Inline>
      </Box>
    );
  }

  if (error && !bundle) {
    return (
      <SectionMessage appearance="error" title="ShipGuard Context Error">
        <Text>{error}</Text>
      </SectionMessage>
    );
  }

  if (!bundle) {
    return null;
  }

  const { readiness, issue, preflightHistory, mcpPromptHint } = bundle;

  return (
    <Box padding="space.150">
      <Stack space="space.200">
        {/* Header Bar: Score + Verdict + Refresh */}
        <Inline spread="space-between" alignBlock="center">
          <Inline space="space.150" alignBlock="center">
            <Heading as="h3">ShipGuard Readiness</Heading>
            <Lozenge appearance={verdictAppearance(readiness.verdict)} isBold>
              {readiness.verdict}
            </Lozenge>
            <Badge
              appearance={readiness.score >= 80 ? 'added' : readiness.score >= 60 ? 'primary' : 'removed'}
              max={100}
            >
              {readiness.score}
            </Badge>
            <Text>/ 100</Text>
          </Inline>
          <ButtonGroup>
            <Button appearance="subtle" onClick={() => setShowMcpPrompt((v) => !v)}>
              {showMcpPrompt ? 'Hide IDE MCP Prompt' : 'Copy IDE MCP Prompt'}
            </Button>
            <Button appearance="subtle" onClick={() => void loadData()} isDisabled={loading}>
              Refresh
            </Button>
          </ButtonGroup>
        </Inline>

        {flashMsg && (
          <SectionMessage appearance="success">
            <Text>{flashMsg}</Text>
          </SectionMessage>
        )}

        {error && (
          <SectionMessage appearance="error">
            <Text>{error}</Text>
          </SectionMessage>
        )}

        {/* Deterministic Readiness Checklist */}
        <Stack space="space.075">
          <Heading as="h4">Ship-Readiness Checklist</Heading>
          {readiness.checklist.map((item) => (
            <Inline key={item.id} space="space.100" alignBlock="center">
              <Lozenge appearance={item.passed ? 'success' : 'removed'}>
                {item.passed ? 'OK' : 'RISK'}
              </Lozenge>
              <Text>
                {item.label}: {item.detail}
              </Text>
            </Inline>
          ))}
        </Stack>

        {/* Active Risk Deductions */}
        {readiness.deductions.length > 0 && (
          <SectionMessage
            appearance={readiness.verdict === 'BLOCKED' ? 'error' : 'warning'}
            title={`Active Risk Deductions (${readiness.deductions.length})`}
          >
            <Stack space="space.050">
              {readiness.deductions.map((d) => (
                <Text key={d.code}>
                  [{d.points} pts] {d.reason}
                </Text>
              ))}
            </Stack>
          </SectionMessage>
        )}

        {/* Interactive Local Pre-flight Action (Works Standalone Without External IDE) */}
        <Stack space="space.100">
          <Heading as="h4">Record Pre-flight Verification (Standalone or IDE MCP)</Heading>
          <Textfield
            name="preflightSummary"
            placeholder="Summary of unit tests, lint, diff checks, or risks..."
            value={note}
            onChange={(e) => setNote(String(e?.target?.value ?? ''))}
          />
          <ButtonGroup>
            <Button
              appearance="primary"
              isDisabled={submitting}
              onClick={() => void handleLocalPreflight('PASS')}
            >
              Record PASS
            </Button>
            <Button
              appearance="warning"
              isDisabled={submitting}
              onClick={() => void handleLocalPreflight('WARN')}
            >
              Record WARN
            </Button>
            <Button
              appearance="danger"
              isDisabled={submitting}
              onClick={() => void handleLocalPreflight('FAIL')}
            >
              Record FAIL
            </Button>
          </ButtonGroup>
        </Stack>

        {/* Copy-Ready MCP Prompt for Cursor / Claude Code / VS Code */}
        {showMcpPrompt && (
          <Stack space="space.075">
            <Heading as="h4">IDE Coding Agent MCP Prompt ({issue.key})</Heading>
            <CodeBlock language="text" text={mcpPromptHint} shouldWrapLongLines />
            <Text>
              Note (RFC-134): To expose Forge rovo:mcp tools to external IDE clients, a Site Admin
              must enable "Expose tools to MCP-compatible apps" under Atlassian Administration →
              Apps → Sites → Connected apps → ShipGuard Context.
            </Text>
          </Stack>
        )}

        {/* Recent Pre-flight History */}
        <Stack space="space.075">
          <Heading as="h4">Recent Pre-flight History ({preflightHistory.length})</Heading>
          {preflightHistory.length === 0 ? (
            <Text>
              No pre-flight verifications yet. Record one above or invoke record-preflight-verification
              from your IDE coding agent via Atlassian MCP.
            </Text>
          ) : (
            preflightHistory.slice(0, 5).map((rec) => (
              <Inline key={rec.id} space="space.100" alignBlock="center">
                <Lozenge appearance={preflightAppearance(rec.status)}>{rec.status}</Lozenge>
                <Text>
                  {rec.summary} ({rec.actor} · {rec.source} · {rec.timestamp.slice(0, 16).replace('T', ' ')} UTC)
                </Text>
              </Inline>
            ))
          )}
        </Stack>
      </Stack>
    </Box>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <IssuePanelApp />
  </React.StrictMode>
);
