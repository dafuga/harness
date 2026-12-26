// @harness-uid u_bl6xl2h4a3
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import type { DetachedCheckPort } from '../tracker-supervisor-service/detachedCheck.types';
import { resolveUpstreamId } from './trackerDependencyWaits';
import type { TrackerDependencyWaitItem } from './trackerDependencyWaits.types';
import { pendingReview } from './trackerDetachedReview';
import { cosReceiptReference } from './trackerHostCos';
import {
	overdueRecheckMs,
	recordWatchdogAlert,
	retainLaunchAlerts
} from './trackerHostWatchdogAlerts';
import type { LandingReceipt, LandingWait } from './trackerLandingHandoffs.types';
import { stallDigest } from './trackerStallEvents';
import { readCachedWatchdogAlert } from './watchdogAlertsCache';

const kind = 'landing-handoff';
const trains = `SELECT id, blocked_reason, blocked_on, blocked_owner, blocked_recheck_at, computer,
	json_extract(clocks,'$.blocked_reason') AS generation FROM items
	WHERE deleted = 0 AND status = 'blocked' AND project = 'harness'
	AND title LIKE '%merge train%' AND title NOT LIKE 'Retro: %'`;

function landingReason(reason?: string | null): reason is string {
	return !!reason && /\bland(?:ing)?\b/i.test(reason) && /#\d+\b/.test(reason);
}

/** Tooling readiness alone cannot authorize a merge-train launch or a new retro. */
export function isLandingWait(store: TrackerPersistenceService, item: TrackerDependencyWaitItem) {
	return (
		landingReason(item.blocked_reason) &&
		!!store.database.prepare(trains + ' AND id = ?').get(item.id)
	);
}

function route(store: TrackerPersistenceService, row: LandingWait) {
	const notes = store.database
		.prepare(
			"SELECT text FROM item_notes WHERE item_id = ? AND text LIKE '%tracker land%' AND text NOT LIKE 'watchdog %' ORDER BY hlc DESC"
		)
		.all(row.id) as { text: string }[];
	const pattern = /tracker land on ([\w.-]+) (?:remains |is )?blocked on ([a-z0-9]{6,10})\b/i;
	const match = notes.map(({ text }) => pattern.exec(text)).find(Boolean);
	const host = match?.[1] ?? row.computer ?? 'unconfirmed';
	const ref = row.blocked_on || match?.[2];
	if (!ref) return { host, dependency: 'unconfirmed' };
	const id = resolveUpstreamId(store.database, ref);
	const upstream =
		id &&
		(store.database.prepare('SELECT status FROM items WHERE id = ?').get(id) as
			| { status: string }
			| undefined);
	return { host, dependency: upstream ? id + ' ' + upstream.status : ref + ' unresolved' };
}

async function inspectBatch(
	row: LandingWait,
	inspect: DetachedCheckPort['inspectPull'],
	signal?: AbortSignal
) {
	const pulls = new Set(row.blocked_reason.match(/#\d+\b/g));
	const results = [];
	for (const number of pulls) {
		signal?.throwIfAborted();
		const pr = Number(number.slice(1));
		const view = await inspect?.({ repo: 'dafuga/harness', pr }).catch(() => undefined);
		const head = view?.head && /^[a-f0-9]{40}$/.test(view.head) ? view.head : undefined;
		results.push({ pr, head, ci: view?.state, review: view?.review });
	}
	return results;
}

function describePulls(
	store: TrackerPersistenceService,
	item_id: string,
	reviewer: string,
	pulls: Awaited<ReturnType<typeof inspectBatch>>
) {
	return pulls
		.map(({ pr, head, ci, review }) => {
			const github = `#${pr} @ ${head ?? 'verify exact head'}, CI ${ci ?? 'unknown'}, GitHub review ${review ?? 'unconfirmed'}`;
			if (!head) return github;
			const hold = pendingReview(store.database, { item_id, pr, head, reviewer });
			const decision = !hold
				? 'approved'
				: hold.startsWith('waiting on ')
					? 'pending'
					: 'changes requested';
			return `${github}, Tracker review ${decision}`;
		})
		.join('; ');
}

/** Only refresh the actionable CoS receipt. Neither a green check nor an acknowledgement releases work. */
export async function sweepLandingHandoffs(
	store: TrackerPersistenceService,
	inspect: DetachedCheckPort['inspectPull'],
	now: number,
	signal?: AbortSignal
) {
	const rows = (store.database.prepare(trains).all() as unknown as LandingWait[]).filter((row) =>
		landingReason(row.blocked_reason)
	);
	retainLaunchAlerts(store, kind, new Set(rows.map((row) => row.id + ':' + kind)));
	for (const row of rows) {
		const pulls = await inspectBatch(row, inspect, signal);
		signal?.throwIfAborted();
		const current = store.database.prepare(trains + ' AND id = ?').get(row.id) as
			| LandingWait
			| undefined;
		if (!current || current.generation !== row.generation) continue;
		const { host, dependency } = route(store, current);
		const owner = current.blocked_owner || 'Chief of Staff';
		const summary = describePulls(store, row.id, owner, pulls);
		const detail = `${summary}. Approval owner: ${owner}. Landing host: ${host}. Tracker tooling: ${dependency}.`;
		prompt(store, current, { host, detail, now });
	}
}

function prompt(
	store: TrackerPersistenceService,
	row: LandingWait,
	input: { host: string; detail: string; now: number }
) {
	const { host, detail, now } = input;
	const key = row.id + ':' + kind;
	const previous = JSON.parse(store.getMeta(key) ?? 'null') as LandingReceipt | null;
	const snapshot = stallDigest(JSON.stringify([row.generation, detail, row.blocked_recheck_at]));
	const same = previous?.snapshot === snapshot;
	const requested = Date.parse(row.blocked_recheck_at ?? '');
	const deadline = same
		? previous.deadline
		: Number.isFinite(requested)
			? requested
			: now + overdueRecheckMs;
	if (
		same &&
		(previous.escalated ||
			now < deadline ||
			store.getMeta('watchdog_cos_ack:' + previous.reference) !== null)
	)
		return;
	const prefix = same
		? 'Chief of Staff acknowledgement overdue. '
		: 'Chief of Staff: acknowledge this landing handoff. ';
	const reason = `${prefix}${detail} Recheck by ${new Date(deadline).toISOString()}. Verify approval for each exact head and all holds before landing. Keep blocked.`;
	recordWatchdogAlert(
		store,
		{
			itemId: row.id,
			kind,
			host,
			reason,
			identity: snapshot + ':' + deadline + ':' + same,
			persist: () => {
				const alert = readCachedWatchdogAlert(store, key)!;
				const receipt: LandingReceipt = {
					snapshot,
					deadline,
					escalated: same,
					reference: cosReceiptReference(alert)
				};
				store.writeMeta({ [key]: JSON.stringify(receipt) });
			}
		},
		now
	);
}
