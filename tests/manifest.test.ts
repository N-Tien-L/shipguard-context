import fs from 'node:fs';
import path from 'node:path';
import yaml from 'js-yaml';
import { describe, expect, it } from 'vitest';

const ROOT = path.resolve(__dirname, '..');
const MANIFEST_PATH = path.join(ROOT, 'manifest.yml');
const PKG_PATH = path.join(ROOT, 'package.json');

describe('Atlassian Forge 2026 Manifest & Zero-Billing Compliance', () => {
  const manifestRaw = fs.readFileSync(MANIFEST_PATH, 'utf-8');
  const manifest = yaml.load(manifestRaw) as Record<string, any>;
  const pkg = JSON.parse(fs.readFileSync(PKG_PATH, 'utf-8'));

  it('enforces app.rovo metadata constraints (tag<=8, description<=100, keywords combined<=50)', () => {
    const rovo = manifest.app?.rovo;
    expect(rovo).toBeDefined();
    expect(typeof rovo.tag).toBe('string');
    expect(rovo.tag.length).toBeGreaterThan(0);
    expect(rovo.tag.length).toBeLessThanOrEqual(8);

    expect(typeof rovo.description).toBe('string');
    expect(rovo.description.length).toBeGreaterThan(0);
    expect(rovo.description.length).toBeLessThanOrEqual(100);

    expect(Array.isArray(rovo.keywords)).toBe(true);
    const combinedLen = rovo.keywords.reduce((acc: number, kw: string) => acc + kw.length, 0);
    expect(combinedLen).toBeLessThanOrEqual(50);
  });

  it('declares exactly one rovo:mcp module with <=30-char name and 3 valid action tools', () => {
    const mcpList = manifest.modules?.['rovo:mcp'];
    expect(Array.isArray(mcpList)).toBe(true);
    expect(mcpList).toHaveLength(1);
    const mcp = mcpList[0];
    expect(mcp.name.length).toBeLessThanOrEqual(30);
    expect(mcp.tools).toEqual([
      'evaluate-release-readiness',
      'get-issue-context-bundle',
      'record-preflight-verification'
    ]);

    const actionKeys = new Set((manifest.modules?.action || []).map((a: any) => a.key));
    const fnKeys = new Set((manifest.modules?.function || []).map((f: any) => f.key));
    for (const toolKey of mcp.tools) {
      expect(actionKeys.has(toolKey)).toBe(true);
    }
    for (const action of manifest.modules?.action || []) {
      expect(fnKeys.has(action.function)).toBe(true);
      expect(['GET', 'CREATE', 'UPDATE', 'DELETE', 'TRIGGER']).toContain(action.actionVerb);
    }
  });

  it('validates rovo:skill module structure and SKILL.md frontmatter rules', () => {
    const skills = manifest.modules?.['rovo:skill'];
    expect(Array.isArray(skills)).toBe(true);
    expect(skills).toHaveLength(1);
    const skill = skills[0];
    // Per Forge rovo:skill spec, manifest entry must NOT include invalid 'name' field
    expect(skill.name).toBeUndefined();
    const skillDir = path.join(ROOT, skill.source.dir);
    const skillMdPath = path.join(skillDir, 'SKILL.md');
    expect(fs.existsSync(skillMdPath)).toBe(true);

    const content = fs.readFileSync(skillMdPath, 'utf-8');
    const fmMatch = content.match(/^---\r?\n([\s\S]*?)\r?\n---/);
    expect(fmMatch).not.toBeNull();
    const fm = yaml.load(fmMatch![1]) as Record<string, any>;
    expect(fm.name).toBe(path.basename(skillDir));
    expect(fm.name.length).toBeLessThanOrEqual(55);
    expect(fm.description.length).toBeGreaterThanOrEqual(50);
    expect(fm.description.length).toBeLessThanOrEqual(1024);

    const allowedTools = String(fm['allowed-tools'] || '').split(/\s+/);
    for (const depTool of skill.dependencies.tools) {
      expect(allowedTools).toContain(depTool);
    }
  });

  it('enforces Jira-only v1 scope and ZERO @forge/llm paid dependencies', () => {
    const scopes: string[] = manifest.permissions?.scopes || [];
    expect(scopes).toEqual([
      'storage:app',
      'read:jira-work',
      'write:jira-work',
      'read:jira-user'
    ]);
    // Ensure no Confluence scopes leaked into v1 (RFC-134 single-product safety)
    expect(scopes.some((s) => s.includes('confluence'))).toBe(false);
    // Ensure @forge/llm (which has 0 free allowance!) is completely absent
    const allDeps = { ...(pkg.dependencies || {}), ...(pkg.devDependencies || {}) };
    expect(allDeps['@forge/llm']).toBeUndefined();
    expect(manifestRaw).not.toContain('@forge/llm');
    expect(manifestRaw).not.toContain('llm:');
  });

  it('wires jira:issuePanel resource and resolver cleanly to existing files', () => {
    const panels = manifest.modules?.['jira:issuePanel'];
    expect(panels).toHaveLength(1);
    const panel = panels[0];
    expect(panel.render).toBe('native');

    const res = (manifest.resources || []).find((r: any) => r.key === panel.resource);
    expect(res).toBeDefined();
    expect(fs.existsSync(path.join(ROOT, res.path))).toBe(true);
  });
});
