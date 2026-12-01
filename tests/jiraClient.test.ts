import { describe, expect, it } from 'vitest';
import { route } from '@forge/api';
import { buildCommentAdf, extractTextFromAdf } from '../src/core/jiraClient';
import { detectSpecOrAdrLink } from '../src/core/scoring';

describe('Jira Client ADF & Forge route regressions', () => {
  it('extracts hyperlink mark hrefs from ADF text nodes for ADR/Spec detection', () => {
    const adfDoc = {
      type: 'doc',
      version: 1,
      content: [
        {
          type: 'paragraph',
          content: [
            { type: 'text', text: 'See ' },
            {
              type: 'text',
              text: 'Auth Architecture Spec',
              marks: [
                {
                  type: 'link',
                  attrs: { href: 'https://acme.atlassian.net/wiki/spaces/ENG/pages/99' }
                }
              ]
            }
          ]
        }
      ]
    };

    const extracted = extractTextFromAdf(adfDoc);
    expect(extracted).toContain('https://acme.atlassian.net/wiki/spaces/ENG/pages/99');

    const detected = detectSpecOrAdrLink({
      key: 'PROJ-7',
      summary: 'Auth update',
      descriptionText: extracted,
      status: 'In Progress',
      statusCategory: 'indeterminate',
      priority: 'High',
      issueType: 'Story',
      assignee: 'Dev',
      components: [],
      fixVersions: [],
      blockers: [],
      remoteLinks: [],
      relatedOpenBugs: []
    });
    expect(detected).toBe(true);
  });

  it('splits multi-line pre-flight comments into separate valid ADF paragraphs', () => {
    const adf = buildCommentAdf('[ShipGuard Pre-flight: PASS] (Dev via mcp-agent)\nAll 20 tests green.');
    expect(adf.body.type).toBe('doc');
    expect(adf.body.version).toBe(1);
    expect(adf.body.content).toHaveLength(2);
    expect(adf.body.content[0].content[0].text).toContain('[ShipGuard Pre-flight: PASS]');
    expect(adf.body.content[1].content[0].text).toBe('All 20 tests green.');
  });

  it('preserves literal commas in Jira fields query when kept in static route template', () => {
    const issueKey = 'PROJ-42';
    const r = route`/rest/api/3/issue/${issueKey}?fields=summary,description,status,priority`;
    expect(r.value).toBe('/rest/api/3/issue/PROJ-42?fields=summary,description,status,priority');
    expect(r.value).not.toContain('%2C');
  });
});
