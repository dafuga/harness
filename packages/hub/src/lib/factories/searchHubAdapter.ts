import type { OwnerHomeSnapshot } from '$reports/lib/projects-sessions/hub-home/hubHome.types';
import { readPublishedHome } from '../../routes/api/hub-home/homeStore';
import { sanitizeIndexEntry } from './SearchServerFactory';
import type { SearchIndexEntry, SearchIndexStore } from './SearchServerFactory.types';
import type {
	HubSearchAdapterOptions,
	HubSearchTaskCandidate,
	HubSearchVaultName
} from './searchHubAdapter.types';

const itemRoute = (path: string, id: string) => `${path}?item=${encodeURIComponent(id)}`;
const toEntry = (
	kind: SearchIndexEntry['kind'],
	id: string,
	entry: Record<string, unknown>,
	nowIso: string
) => {
	const sanitized = sanitizeIndexEntry({ op: 'upsert', kind, id, entry }, nowIso);
	return sanitized ? [sanitized] : [];
};
function addTask(tasks: Map<string, HubSearchTaskCandidate>, item: HubSearchTaskCandidate): void {
	const prev = tasks.get(item.id);
	const rank = (t: HubSearchTaskCandidate) =>
		(Date.parse(t.updatedAt) || 0) * 10 +
		[t.project, t.subtitle, t.status, t.updatedAt].filter(Boolean).length;
	if (!prev || rank(item) > rank(prev)) tasks.set(item.id, item);
}
function addOverviewTasks(s: OwnerHomeSnapshot, tasks: Map<string, HubSearchTaskCandidate>): void {
	if (s.overview.status !== 'ready') return;
	for (const card of s.overview.projects)
		for (const i of card.items)
			addTask(tasks, { id: i.id, title: i.title, project: card.agent, subtitle: i.workLabel, status: i.status, updatedAt: i.updatedAt, route: itemRoute('/tasks', i.id) });
}
function collectTasks(snapshot: OwnerHomeSnapshot): HubSearchTaskCandidate[] {
	const tasks = new Map<string, HubSearchTaskCandidate>();
	addOverviewTasks(snapshot, tasks);
	for (const p of snapshot.liveOverview?.projects ?? [])
		for (const r of p.rows)
			addTask(tasks, { id: r.itemId, title: r.title, project: p.agent, subtitle: r.now ?? undefined, status: r.state, updatedAt: r.updatedAt, route: itemRoute('/tasks', r.itemId) });
	for (const a of snapshot.openAsks ?? [])
		addTask(tasks, { id: a.itemId, title: a.title, project: a.agentName, subtitle: a.question, status: undefined, updatedAt: a.since, route: itemRoute('/tasks', a.itemId) });
	return [...tasks.values()];
}
function collectPlansAndAgents(s: OwnerHomeSnapshot, ownerId: string, nowIso: string) {
	return [
		...s.plans.flatMap((p) => toEntry('plans', p.id, { title: p.title, project: p.project ?? undefined, status: p.state, updatedAt: p.updatedAt, route: itemRoute('/plans', p.id), ownerId }, nowIso)),
		...s.agents.flatMap((a) => toEntry('agents', a.id, { title: a.name, project: a.name, subtitle: a.task || undefined, status: a.state, updatedAt: a.since, route: itemRoute('/agents', a.id), ownerId }, nowIso))
	];
}
function collectSchedules(s: OwnerHomeSnapshot, ownerId: string, nowIso: string) {
	return [
		...(s.reminders ?? []).flatMap((r) => toEntry('schedules', r.itemId, { title: r.title, project: r.project ?? undefined, subtitle: r.repeats ?? undefined, updatedAt: r.updatedAt, route: itemRoute('/reminders', r.itemId), ownerId }, nowIso)),
		...[...s.scheduled, ...(s.overdue ?? [])].flatMap((r) => toEntry('schedules', r.id, { title: r.title, project: r.agent ?? undefined, subtitle: r.scheduleText ?? undefined, updatedAt: r.at, route: itemRoute('/reminders', r.id), ownerId }, nowIso))
	];
}
function collectEntries(s: OwnerHomeSnapshot, ownerId: string, nowIso: string): SearchIndexEntry[] {
	const tasks = collectTasks(s).flatMap((t) => toEntry('tasks', t.id, { ...t, ownerId }, nowIso));
	const prefs = toEntry('settings', 'settings-preferences', { title: 'Settings', subtitle: 'Task layout and preferences', route: '/settings', ownerId, updatedAt: nowIso }, nowIso);
	return [...tasks, ...collectPlansAndAgents(s, ownerId, nowIso), ...collectSchedules(s, ownerId, nowIso), ...prefs];
}

/** Projects real approved Hub snapshot data strictly scoped to ownerId; skips private chat bodies. */
export function projectHomeSnapshotToSearchEntries(
	snapshot: OwnerHomeSnapshot,
	ownerId: string,
	nowIso: string
): SearchIndexEntry[] {
	return ownerId.trim() ? collectEntries(snapshot, ownerId, nowIso) : [];
}

/** Projects Vault entries by name and safe metadata only; never secrets, URLs, or notes. */
export function projectVaultNamesToSearchEntries(
	vaultNames: readonly HubSearchVaultName[],
	ownerId: string,
	nowIso: string
): SearchIndexEntry[] {
	if (!ownerId.trim()) return [];
	return vaultNames.flatMap((v) =>
		toEntry(
			'vault',
			v.id,
			{
				name: v.name,
				project: v.project,
				ownerId,
				updatedAt: v.updatedAt ?? nowIso,
				route: itemRoute('/vault', v.id)
			},
			nowIso
		)
	);
}

async function readHubSearchIndex(
	options: HubSearchAdapterOptions
): ReturnType<SearchIndexStore['read']> {
	const ownerId = options.ownerId?.trim();
	if (!ownerId || !options.bucket) return null;
	const nowIso = new Date(options.now).toISOString();
	const snapshot = await readPublishedHome(options.bucket, ownerId, options.now);
	if (!snapshot) return null;
	const entries = projectHomeSnapshotToSearchEntries(snapshot, ownerId, nowIso);
	if (options.readVaultNames) {
		entries.push(
			...projectVaultNamesToSearchEntries(await options.readVaultNames(), ownerId, nowIso)
		);
	}
	return { version: 1, updatedAt: nowIso, entries };
}

/** Read-only SearchIndexStore backed by the owner's published Hub Home snapshot. */
export function createHubSearchIndexStore(options: HubSearchAdapterOptions): SearchIndexStore {
	return {
		read: () => readHubSearchIndex(options),
		write: async () => {
			throw new Error('Hub search index is read-only from the live Home snapshot.');
		}
	};
}
