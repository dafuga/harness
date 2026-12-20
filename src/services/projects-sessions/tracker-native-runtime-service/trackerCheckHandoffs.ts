// @harness-uid u_bl6xl2h4a3
import { TrackerMachineRepository } from '../../../repositories/projects-sessions/TrackerMachineRepository';
import { trackerSampleOfflineMs } from '../../../utils/projects-sessions/trackerMachineStatus';
import { randomUUID } from 'node:crypto';
import type { SqliteDatabase } from '../../../core/development-tooling/sqliteTypes';
import {
	checkExecutionRoute,
	checkExecutionRouteHost,
	classifyCheckExecutionContext
} from '../../../utils/projects-sessions/checkExecutionContext';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import { overdueRecheckMs, recordWatchdogAlert } from './trackerHostWatchdogAlerts';
import { stallAlertWake } from './trackerStallEvents';
import type {
	CheckHandoffInfo,
	CheckHandoffRecord,
	CheckHandoffStep,
	PreparedCheckHandoff
} from './trackerCheckHandoffs.types';

export const checkHandoffAlertKind = 'check-handoff';
const handoffOwner = 'Chief of Staff';
const schema = `CREATE TABLE IF NOT EXISTS tracker_check_handoffs (
	item_id TEXT PRIMARY KEY, kind TEXT NOT NULL, "commit" TEXT, base TEXT, request_id TEXT,
	route_host TEXT NOT NULL, owner TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'active',
	recheck_at INTEGER NOT NULL, last_alert_key TEXT, created_at INTEGER NOT NULL,
	updated_at INTEGER NOT NULL
);`;

export function ensureCheckHandoffSchema(database: SqliteDatabase): void {
	database.exec(schema);
}

export function getCheckHandoff(
	database: SqliteDatabase,
	itemId: string
): CheckHandoffRecord | undefined {
	ensureCheckHandoffSchema(database);
	return database.prepare('SELECT * FROM tracker_check_handoffs WHERE item_id = ?').get(itemId) as
		| CheckHandoffRecord
		| undefined;
}

export function activeCheckHandoff(
	store: TrackerPersistenceService,
	itemId: string
): CheckHandoffRecord | undefined {
	const record = getCheckHandoff(store.database, itemId);
	return record && (record.state === 'active' || record.state === 'escalated') ? record : undefined;
}

/** The newest relevant note wins. A later pass cancels the failure. */
export function executionContextForItem(
	parent: { notes_log?: readonly { text: string }[] },
	reason: string
): CheckHandoffInfo | undefined {
	for (const { text } of [...(parent.notes_log ?? [])].reverse()) {
		const info = infoFromNote(text);
		if (info) return info;
		if (/Shared check (?:passed|failed|blocked|cancelled)\b/.test(text)) return undefined;
	}
	const context = classifyCheckExecutionContext(reason);
	return context ? { kind: context.kind, ...extracted(reason) } : undefined;
}

function infoFromNote(text: string): CheckHandoffInfo | undefined {
	const context = classifyCheckExecutionContext(text);
	if (!context) return undefined;
	if (!/Shared check|Landing command failed|execution context:/i.test(text)) return undefined;
	return { kind: context.kind, ...extracted(text) };
}

function extracted(text: string): Omit<CheckHandoffInfo, 'kind'> {
	const commit = firstGroup(text, [/for ([a-f0-9]{40})\b/i, /--commit[=\s"]*([a-f0-9]{40})\b/i]);
	const requestId = firstGroup(text, [
		/\(request ([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\)/i,
		/\b([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\b/i
	]);
	const base = /against base ([a-f0-9]{40})\b/i.exec(text)?.[1];
	return {
		...(commit && { commit: commit.toLowerCase() }),
		...(requestId && { requestId: requestId.toLowerCase() }),
		...(base && { base: base.toLowerCase() })
	};
}

function firstGroup(text: string, patterns: readonly RegExp[]): string | undefined {
	for (const pattern of patterns) {
		const match = pattern.exec(text)?.[1];
		if (match) return match;
	}
	return undefined;
}

export function handoffHost(
	store: TrackerPersistenceService,
	kind: CheckHandoffInfo['kind'],
	now: number
) {
	if (kind !== 'lease-rejected') return checkExecutionRouteHost;
	const samples = new TrackerMachineRepository(store.database).latest();
	for (const node of [checkExecutionRouteHost, 'daniel-primary-mbp', 'dcnuc3']) {
		const age = now - Date.parse(samples.get(node)?.at ?? '');
		if (age >= 0 && age <= trackerSampleOfflineMs) return node;
	}
	return store.node === 'dcnuc3' ? store.node : 'daniel-primary-mbp';
}

/** A new candidate supersedes the previous handoff. Replays alert only once. */
export function prepareCheckHandoff(
	store: TrackerPersistenceService,
	{ itemId, info }: { itemId: string; info: CheckHandoffInfo },
	now: number
): PreparedCheckHandoff {
	ensureCheckHandoffSchema(store.database);
	const identity = handoffIdentity(itemId, info);
	const existing = getCheckHandoff(store.database, itemId);
	if (existing && existing.state !== 'cleared' && existing.last_alert_key === identity)
		return { record: existing, created: false, ...handoffText(existing) };
	const record = upsertHandoff(store, { itemId, info, identity }, now);
	recordWatchdogAlert(
		store,
		{
			itemId,
			kind: checkHandoffAlertKind,
			key: `${itemId}:${checkHandoffAlertKind}`,
			reason: handoffText(record).alertReason,
			...(info.kind === 'lease-rejected' && { host: record.route_host }),
			identity,
			localOnly: true,
			persist: () => store.writeMeta({ [stallAlertWake]: randomUUID() })
		},
		now
	);
	return { record, created: true, ...handoffText(record) };
}

export function checkHandoffOperation({
	store,
	fresh,
	itemId,
	info,
	now,
	actor
}: {
	store: TrackerPersistenceService;
	fresh: { status: string | null; blocked_reason?: string | null };
	itemId: string;
	info: CheckHandoffInfo | undefined;
	now: number;
	actor: string;
}): CheckHandoffStep | undefined {
	const handled =
		activeCheckHandoff(store, itemId) && fresh.blocked_reason?.includes('shared-check handoff (');
	if (handled || !info || fresh.status !== 'blocked') return handled ? {} : undefined;
	const prepared = prepareCheckHandoff(store, { itemId, info }, now);
	if (!prepared.created) return {};
	return {
		operation: {
			itemId,
			fields: {
				status: 'blocked',
				blocked_reason: prepared.blockReason,
				'note+': `Shared-check handoff: ${prepared.alertReason}`
			},
			actor
		}
	};
}

function upsertHandoff(
	store: TrackerPersistenceService,
	{ itemId, info, identity }: { itemId: string; info: CheckHandoffInfo; identity: string },
	now: number
): CheckHandoffRecord {
	store.database
		.prepare(
			`INSERT INTO tracker_check_handoffs(
				item_id, kind, "commit", base, request_id, route_host, owner, state, recheck_at,
				last_alert_key, created_at, updated_at
			) VALUES (?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?, ?)
			ON CONFLICT(item_id) DO UPDATE SET
				kind = excluded.kind, "commit" = excluded."commit", base = excluded.base,
				request_id = excluded.request_id, route_host = excluded.route_host,
				owner = excluded.owner, state = 'active', recheck_at = excluded.recheck_at,
				last_alert_key = excluded.last_alert_key, updated_at = excluded.updated_at`
		)
		.run(
			itemId,
			info.kind,
			info.commit ?? null,
			info.base ?? null,
			info.requestId ?? null,
			handoffHost(store, info.kind, now),
			handoffOwner,
			now + overdueRecheckMs,
			identity,
			now,
			now
		);
	return getCheckHandoff(store.database, itemId)!;
}

function handoffIdentity(itemId: string, info: CheckHandoffInfo): string {
	return `${itemId}:check-handoff:${info.kind}:${info.commit ?? ''}:${info.requestId ?? ''}`;
}

export function handoffText(record: CheckHandoffRecord) {
	const candidate = record.commit ? ` for ${record.commit}` : '';
	const request = record.request_id ? ` for request ${record.request_id}` : '';
	return {
		blockReason: `waiting on ${handoffOwner} shared-check handoff (${record.kind})${candidate}`,
		alertReason:
			`Terminal shared-check failure (${record.kind})${request}${candidate}. ` +
			`Owner: ${handoffOwner}. Recheck deadline: ${new Date(record.recheck_at).toISOString()}. ` +
			`Route: ${checkExecutionRoute(record.kind, record.route_host)}. No local retry is queued; review and queue gates are unchanged.`
	};
}
