// @harness-uid u_4y4hyawg6f
import type { OwnerHomeSnapshot } from '../../lib/projects-sessions/hub-home/hubHome.types';
import { sanitizeText } from '../../lib/projects-sessions/project-overview/projectOverviewPrivacy';
import type { HomeSnapshotCache } from './homeSnapshotCache.types';

const prefix = 'harness:home:v1:';
const omitted =
	/^(attachments|planning|notes|signIns|providerSignIns|token|credential|authorization|cookie|password|secret|api[_-]?key|private[_-]?key|access[_-]?token|refresh[_-]?token)$/i;

/** Storage is scoped both to this origin (or Electron profile) and the verified account. */
function readHomeSnapshotCache(account: string): HomeSnapshotCache | null {
	try {
		const value = globalThis.localStorage.getItem(prefix + account);
		if (!value) return null;
		const record: HomeSnapshotCache | null = JSON.parse(value);
		if (!record || record.account !== account || !Number.isSafeInteger(record.at)) return null;
		if (!Array.isArray(record.controlled) || !cacheable(record.snapshot)) return null;
		return record;
	} catch {
		return null;
	}
}

function cacheable(snapshot: OwnerHomeSnapshot | null | undefined): snapshot is OwnerHomeSnapshot {
	return (
		snapshot?.overview?.status === 'ready' &&
		!snapshot.incomplete &&
		Array.isArray(snapshot.overview.projects) &&
		Array.isArray(snapshot.overview.machines) &&
		Array.isArray(snapshot.agents) &&
		Array.isArray(snapshot.plans) &&
		Array.isArray(snapshot.scheduled) &&
		Boolean(snapshot.providers)
	);
}

/** Persist only display data. Session streams, chat, attachments and provider identities stay out. */
function saveHomeSnapshotCache(record: HomeSnapshotCache): void {
	if (!cacheable(record.snapshot)) return;
	const snapshot = record.snapshot;
	const display: OwnerHomeSnapshot = {
		overview: snapshot.overview,
		providerPreference: snapshot.providerPreference,
		projectDirectory: snapshot.projectDirectory,
		agents: snapshot.agents.map((agent) => ({ ...agent, messages: [] })),
		openAsks: snapshot.openAsks,
		reminders: snapshot.reminders,
		plans: snapshot.plans,
		scheduled: snapshot.scheduled,
		overdue: snapshot.overdue,
		liveOverview: snapshot.liveOverview && {
			...snapshot.liveOverview,
			machines: snapshot.liveOverview.machines.map(
				({ sessions: _sessions, signIns: _signIns, providerSignIns: _providers, ...machine }) =>
					machine
			)
		},
		providers: {
			...snapshot.providers,
			quota: snapshot.providers.quota?.map((entry) => ({ ...entry, account: null })) ?? null
		}
	};
	try {
		const text = JSON.stringify({ ...record, snapshot: display }, (name, value: unknown) => {
			if (omitted.test(name)) return undefined;
			return typeof value === 'string' && name !== 'account' ? sanitizeText(value) : value;
		});
		globalThis.localStorage.setItem(prefix + record.account, text);
	} catch {
		// Full or disabled storage must never interrupt a live Home reading.
	}
}

function clearHomeSnapshotCache(account: string): void {
	try {
		globalThis.localStorage.removeItem(prefix + account);
	} catch {
		// Storage can be disabled.
	}
}

export const homeSnapshotCache = {
	read: readHomeSnapshotCache,
	save: saveHomeSnapshotCache,
	clear: clearHomeSnapshotCache
};

export function homeSnapshotFreshness(at: number | null, updating: boolean): string {
	if (updating) return 'Updating…';
	if (at === null) return '';
	return (
		'As of ' +
		new Date(at).toLocaleTimeString(undefined, {
			hour: '2-digit',
			minute: '2-digit',
			hourCycle: 'h23'
		})
	);
}
