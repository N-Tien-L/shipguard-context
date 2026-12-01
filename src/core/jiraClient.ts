import api, { route } from '@forge/api';
import type {
  JiraClient,
  JiraIssueSnapshot,
  LinkedBlocker,
  RelatedOpenBug,
  RemoteSpecLink
} from './types';

interface AdfMark {
  type?: string;
  attrs?: Record<string, unknown>;
}

interface AdfNode {
  type?: string;
  text?: string;
  marks?: AdfMark[];
  attrs?: Record<string, unknown>;
  content?: AdfNode[];
}

/**
 * Converts Jira Cloud Atlassian Document Format (ADF) JSON into plain text
 * while preserving markdown-like checkboxes, inlineCards, and hyperlink mark URLs
 * for deterministic AC/spec detection.
 */
export function extractTextFromAdf(node: unknown): string {
  if (typeof node === 'string') {
    return node;
  }
  if (!node || typeof node !== 'object') {
    return '';
  }

  const adf = node as AdfNode;
  if (adf.type === 'text' && typeof adf.text === 'string') {
    const linkMark = Array.isArray(adf.marks)
      ? adf.marks.find((m) => m?.type === 'link' && typeof m?.attrs?.href === 'string')
      : undefined;
    if (linkMark && typeof linkMark.attrs?.href === 'string') {
      const href = linkMark.attrs.href;
      return adf.text.includes(href) ? adf.text : `${adf.text} (${href})`;
    }
    return adf.text;
  }
  if (adf.type === 'hardBreak') {
    return '\n';
  }
  if (adf.type === 'inlineCard' && typeof adf.attrs?.url === 'string') {
    return adf.attrs.url;
  }
  if (adf.type === 'taskItem') {
    const done = adf.attrs?.state === 'DONE' ? 'x' : ' ';
    const inner = (adf.content || []).map(extractTextFromAdf).join('').trim();
    return `- [${done}] ${inner}\n`;
  }

  const children = Array.isArray(adf.content)
    ? adf.content.map(extractTextFromAdf).join('')
    : '';

  if (adf.type === 'paragraph' || adf.type === 'heading' || adf.type === 'listItem') {
    return `${children}\n`;
  }
  return children;
}

export function buildCommentAdf(bodyText: string) {
  const lines = bodyText
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const paragraphs = (lines.length > 0 ? lines : [bodyText]).map((line) => ({
    type: 'paragraph',
    content: [{ type: 'text', text: line }]
  }));
  return {
    body: {
      type: 'doc',
      version: 1,
      content: paragraphs
    }
  };
}

export function escapeJqlValue(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/"/g, '\\"');
}

function parseIssueBlockers(rawIssue: Record<string, any>): LinkedBlocker[] {
  const links = Array.isArray(rawIssue?.fields?.issuelinks) ? rawIssue.fields.issuelinks : [];
  const blockers: LinkedBlocker[] = [];

  for (const link of links) {
    const inwardLabel = String(link?.type?.inward || '').toLowerCase();
    if (link?.inwardIssue && inwardLabel.includes('blocked')) {
      const target = link.inwardIssue;
      const statusName = String(target?.fields?.status?.name || 'Unknown');
      const statusCategory = String(target?.fields?.status?.statusCategory?.key || '');
      const resolved = statusCategory.toLowerCase() === 'done';
      blockers.push({
        key: String(target.key || ''),
        summary: String(target?.fields?.summary || ''),
        status: statusName,
        statusCategory,
        resolved
      });
    }
  }
  return blockers;
}

function mapRawIssueToSnapshot(
  rawIssue: Record<string, any>,
  remoteLinks: RemoteSpecLink[],
  relatedOpenBugs: RelatedOpenBug[]
): JiraIssueSnapshot {
  const fields = rawIssue?.fields || {};
  const components = Array.isArray(fields.components)
    ? fields.components.map((c: any) => String(c?.name || '')).filter(Boolean)
    : [];
  const fixVersions = Array.isArray(fields.fixVersions)
    ? fields.fixVersions.map((v: any) => String(v?.name || '')).filter(Boolean)
    : [];

  return {
    key: String(rawIssue.key || ''),
    summary: String(fields.summary || ''),
    descriptionText: extractTextFromAdf(fields.description).trim(),
    status: String(fields.status?.name || 'Unknown'),
    statusCategory: String(fields.status?.statusCategory?.key || ''),
    priority: String(fields.priority?.name || 'Medium'),
    issueType: String(fields.issuetype?.name || 'Task'),
    assignee: fields.assignee?.displayName ? String(fields.assignee.displayName) : null,
    components,
    fixVersions,
    blockers: parseIssueBlockers(rawIssue),
    remoteLinks,
    relatedOpenBugs,
    updatedAt: fields.updated ? String(fields.updated) : undefined
  };
}

export function createForgeJiraClient(): JiraClient {
  async function fetchRemoteLinks(issueKey: string): Promise<RemoteSpecLink[]> {
    try {
      const res = await api
        .asUser()
        .requestJira(route`/rest/api/3/issue/${issueKey}/remotelink`, {
          headers: { Accept: 'application/json' }
        });
      if (!res.ok) return [];
      const data = await res.json();
      if (!Array.isArray(data)) return [];
      return data
        .map((item: any) => ({
          title: String(item?.object?.title || item?.object?.url || 'Remote Link'),
          url: String(item?.object?.url || '')
        }))
        .filter((l) => Boolean(l.url));
    } catch {
      return [];
    }
  }

  async function fetchComponentOpenBugs(
    projectKey: string,
    issueKey: string,
    components: string[]
  ): Promise<RelatedOpenBug[]> {
    if (components.length === 0) return [];
    const compList = components.map((c) => `"${escapeJqlValue(c)}"`).join(', ');
    const jql = `project = "${escapeJqlValue(projectKey)}" AND issuetype = Bug AND statusCategory != Done AND component in (${compList}) AND key != "${escapeJqlValue(issueKey)}" ORDER BY priority DESC`;

    try {
      const res = await api
        .asUser()
        .requestJira(route`/rest/api/3/search/jql`, {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            jql,
            maxResults: 5,
            fields: ['summary', 'priority', 'status', 'components']
          })
        });
      if (!res.ok) return [];
      const data = await res.json();
      const issues = Array.isArray(data?.issues) ? data.issues : [];
      return issues.map((bug: any) => ({
        key: String(bug.key || ''),
        summary: String(bug.fields?.summary || ''),
        priority: String(bug.fields?.priority?.name || 'Medium'),
        status: String(bug.fields?.status?.name || 'Open'),
        components: Array.isArray(bug.fields?.components)
          ? bug.fields.components.map((c: any) => String(c?.name || '')).filter(Boolean)
          : []
      }));
    } catch {
      return [];
    }
  }

  return {
    async getIssueSnapshot(issueKey: string): Promise<JiraIssueSnapshot> {
      // Keep static comma-separated fields literal in the route template (avoid query encodeURIComponent on commas)
      const res = await api
        .asUser()
        .requestJira(
          route`/rest/api/3/issue/${issueKey}?fields=summary,description,status,priority,issuetype,assignee,components,fixVersions,issuelinks,updated`,
          {
            headers: { Accept: 'application/json' }
          }
        );

      if (!res.ok) {
        const errBody = await res.text();
        throw new Error(`Jira API error (${res.status}) fetching ${issueKey}: ${errBody.slice(0, 200)}`);
      }

      const rawIssue = await res.json();
      const projectKey = issueKey.split('-')[0] || '';
      const components = Array.isArray(rawIssue?.fields?.components)
        ? rawIssue.fields.components.map((c: any) => String(c?.name || '')).filter(Boolean)
        : [];

      const [remoteLinks, relatedOpenBugs] = await Promise.all([
        fetchRemoteLinks(issueKey),
        fetchComponentOpenBugs(projectKey, issueKey, components)
      ]);

      return mapRawIssueToSnapshot(rawIssue, remoteLinks, relatedOpenBugs);
    },

    async searchReleaseIssues(
      projectKey: string,
      fixVersion?: string
    ): Promise<JiraIssueSnapshot[]> {
      const safeProject = escapeJqlValue(projectKey);
      const searchFields = [
        'summary',
        'description',
        'status',
        'priority',
        'issuetype',
        'assignee',
        'components',
        'fixVersions',
        'issuelinks',
        'updated'
      ];

      const runJql = (jql: string) =>
        api.asUser().requestJira(route`/rest/api/3/search/jql`, {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            jql,
            maxResults: 50,
            fields: searchFields
          })
        });

      const primaryJql = fixVersion
        ? `project = "${safeProject}" AND fixVersion = "${escapeJqlValue(fixVersion)}" ORDER BY priority DESC, updated DESC`
        : `project = "${safeProject}" AND (sprint in openSprints() OR statusCategory != Done) ORDER BY priority DESC, updated DESC`;

      let res = await runJql(primaryJql);

      // Kanban / Business projects without Jira Software sprints reject openSprints() with HTTP 400
      if (!res.ok && res.status === 400 && !fixVersion) {
        res = await runJql(
          `project = "${safeProject}" AND statusCategory != Done ORDER BY priority DESC, updated DESC`
        );
      }

      if (!res.ok) {
        const errBody = await res.text();
        throw new Error(`Jira JQL search error (${res.status}) for ${projectKey}: ${errBody.slice(0, 200)}`);
      }

      const data = await res.json();
      const rawIssues = Array.isArray(data?.issues) ? data.issues : [];
      return rawIssues.map((raw: any) => mapRawIssueToSnapshot(raw, [], []));
    },

    async addIssueComment(issueKey: string, bodyText: string): Promise<void> {
      const adfBody = buildCommentAdf(bodyText);

      const res = await api
        .asUser()
        .requestJira(route`/rest/api/3/issue/${issueKey}/comment`, {
          method: 'POST',
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json'
          },
          body: JSON.stringify(adfBody)
        });

      if (!res.ok) {
        const errBody = await res.text();
        throw new Error(`Failed to post Jira comment on ${issueKey} (${res.status}): ${errBody.slice(0, 200)}`);
      }
    },

    async getCurrentActorName(): Promise<string> {
      try {
        const res = await api.asUser().requestJira(route`/rest/api/3/myself`, {
          headers: { Accept: 'application/json' }
        });
        if (!res.ok) return 'IDE Agent';
        const data = await res.json();
        return String(data?.displayName || data?.emailAddress || 'IDE Agent');
      } catch {
        return 'IDE Agent';
      }
    }
  };
}
