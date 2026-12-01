import { kvs } from '@forge/kvs';
import type { PreflightRecord, PreflightStore, ReleaseSnapshot } from './types';

const MAX_PREFLIGHTS_PER_ISSUE = 10;
const MAX_SNAPSHOTS_PER_RELEASE = 10;

export function preflightKey(issueKey: string): string {
  return `preflight:${issueKey.toUpperCase()}`;
}

export function snapshotKey(projectKey: string, scopeKey: string): string {
  const safeScope = scopeKey.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 60);
  return `snapshot:${projectKey.toUpperCase()}:${safeScope}`;
}

export function createForgeKvsStore(): PreflightStore {
  return {
    async getPreflights(issueKey: string): Promise<PreflightRecord[]> {
      const stored = await kvs.get<PreflightRecord[]>(preflightKey(issueKey));
      return Array.isArray(stored) ? stored : [];
    },

    async appendPreflight(issueKey: string, record: PreflightRecord): Promise<PreflightRecord[]> {
      const existing = await this.getPreflights(issueKey);
      const updated = [record, ...existing].slice(0, MAX_PREFLIGHTS_PER_ISSUE);
      await kvs.set(preflightKey(issueKey), updated);
      return updated;
    },

    async getReleaseSnapshots(projectKey: string, scopeKey: string): Promise<ReleaseSnapshot[]> {
      const stored = await kvs.get<ReleaseSnapshot[]>(snapshotKey(projectKey, scopeKey));
      return Array.isArray(stored) ? stored : [];
    },

    async appendReleaseSnapshot(
      projectKey: string,
      scopeKey: string,
      snapshot: ReleaseSnapshot
    ): Promise<ReleaseSnapshot[]> {
      const existing = await this.getReleaseSnapshots(projectKey, scopeKey);
      const updated = [snapshot, ...existing].slice(0, MAX_SNAPSHOTS_PER_RELEASE);
      await kvs.set(snapshotKey(projectKey, scopeKey), updated);
      return updated;
    }
  };
}
