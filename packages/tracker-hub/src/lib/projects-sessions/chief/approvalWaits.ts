import { trackerReviewer } from '../../../../../../src/utils/projects-sessions/trackerReviewer';
import { nextMonotonicHlc } from '../reviews-drafts/reviewedAsksJob';
import { insertJournalOperation } from '../store/TrackerHubSqlStore';
import {
	readRecentRuns,
	remainingApprovalHolds,
	safeJsonRecord,
	stringOrNull
} from './approvalWaitHolds';
import type { ApprovalDecision, ApprovalItemRow, ParsedApprovalItem } from './approvalWaits.types';
import type { EnqueueEntry, ScanContext } from './chiefAlerts.types';
import { readChiefMeta, writeChiefMeta } from './chiefAlertsSchema';

const leadingWait = /^waiting on (?:item )?([a-z0-9]{6,10})\b/i;

/**
 * Find approval-blocked items whose upstream has a recorded Daniel or Chief of Staff decision
 * since the wait began. Writes one prompt receipt and one journal note per decision; leaves the
 * item blocked and launches nothing.
 */
export function scanApprovalWaits(ctx: ScanContext): EnqueueEntry[] {
	const rows = ctx.sql
		.exec<ApprovalItemRow>(
			`SELECT id, state, clocks, updated_at FROM items
			WHERE json_extract(state, '$.status') = 'blocked'
			AND json_extract(state, '$.blocked_approval') IS NOT NULL
			ORDER BY id`
		)
		.toArray();
	if (rows.length === 0) return [];
	const entries: EnqueueEntry[] = [];
	let recentRuns: Record<string, unknown>[] | undefined;
	for (const row of rows) {
		const item = parseItem(row);
		if (isDeleted(item.state) || typeof item.state.title !== 'string') continue;
		const entry = evaluateItem(ctx, item, () => (recentRuns ??= readRecentRuns(ctx.sql)));
		if (entry) entries.push(entry);
	}
	return entries;
}

function evaluateItem(
	ctx: ScanContext,
	item: ParsedApprovalItem,
	getRecentRuns: () => readonly Record<string, unknown>[]
): EnqueueEntry | undefined {
	const ref = waitRef(item.state);
	const approvalSince = stringOrNull(item.state.blocked_approval);
	if (!ref || !approvalSince) return undefined;
	const upstreamId = resolveUpstreamId(ctx.sql, ref);
	if (!upstreamId) return undefined;
	const approval = readApproval(ctx.sql, upstreamId, approvalSince);
	if (!approval) return undefined;
	const identity = `${upstreamId}:${approval.answeredAt}`;
	const seenKey = `approval_prompted:${item.id}`;
	if (readChiefMeta(ctx.sql, seenKey) === identity) return undefined;
	const entry = buildPromptEntry(ctx, item, { upstreamId, approval, identity }, getRecentRuns);
	writeChiefMeta(ctx.sql, seenKey, identity);
	insertJournalOperation(
		ctx.sql,
		{
			op_id: `approval-released:${item.id}:${identity}`,
			item_id: item.id,
			fields: { 'note+': `watchdog approval-released: ${String(entry.payload.text)}` },
			hlc: nextMonotonicHlc(ctx.now, item.clocks, ctx.node),
			node: ctx.node,
			actor: 'chief:approval-waits'
		},
		ctx.now
	);
	return entry;
}

function buildPromptEntry(
	ctx: ScanContext,
	item: ParsedApprovalItem,
	info: { upstreamId: string; approval: ApprovalDecision; identity: string },
	getRecentRuns: () => readonly Record<string, unknown>[]
): EnqueueEntry {
	const { upstreamId, approval, identity } = info;
	const upstreamShort = upstreamId.slice(0, 6);
	const decider = trackerReviewer(approval.actor) === 'chief' ? 'Chief of Staff' : 'Daniel';
	const owner =
		[stringOrNull(item.state.blocked_owner), stringOrNull(item.state.owner)].find(Boolean) ??
		'Chief of Staff';
	const holds = remainingApprovalHolds(ctx, item, getRecentRuns);
	const reason =
		`${decider} recorded a decision on ${upstreamShort}. Owner: ${owner}. ` +
		`Read it on ${upstreamShort}, then unblock ${item.id.slice(0, 6)} if it approves the work. ` +
		`Nothing was launched.${holds}`;
	return {
		id: `alert|approval_released|${item.id}|${identity}`,
		kind: 'approval_released',
		itemId: item.id,
		payload: {
			event: 'approval_released',
			to: 'chief_of_staff',
			item_id: item.id,
			title: stringOrNull(item.state.title),
			status: stringOrNull(item.state.status),
			needs_daniel: Boolean(item.state.needs_daniel) && !item.state.resolved,
			question: stringOrNull(item.state.question),
			blocked_reason: stringOrNull(item.state.blocked_reason),
			upstream_id: upstreamId,
			owner,
			decider,
			identity,
			text: reason,
			node: ctx.node,
			occurred_at: new Date(ctx.now).toISOString()
		}
	};
}

function readApproval(
	sql: SqlStorage,
	upstreamId: string,
	approvalSince: string
): ApprovalDecision | undefined {
	const row = sql
		.exec<ApprovalItemRow>(
			'SELECT id, state, clocks, updated_at FROM items WHERE id = ?',
			upstreamId
		)
		.toArray()[0];
	if (!row) return undefined;
	const upstream = parseItem(row);
	const answer = upstream.state.answer;
	const answeredAt = stringOrNull(upstream.state.answered_at);
	if (answer == null || !answeredAt) return undefined;
	if (Date.parse(answeredAt) < Date.parse(approvalSince)) return undefined;
	const answeredBy = stringOrNull(upstream.state.answered_by);
	const clock = upstream.clocks.answered_at;
	const actor = clock ? readOpActor(sql, upstreamId, clock) : null;
	if (!isDecision(actor, answeredBy)) return undefined;
	return { answeredAt, answeredBy, actor };
}

function readOpActor(sql: SqlStorage, itemId: string, hlc: string): string | null {
	const row = sql
		.exec<{
			actor: string | null;
		}>('SELECT actor FROM ops WHERE item_id = ? AND hlc = ? LIMIT 1', itemId, hlc)
		.toArray()[0];
	return row?.actor ?? null;
}

/** The Hub sends Daniel's taps without an actor; every Tracker command names one. */
function isDecision(actor: string | null, answeredBy: string | null): boolean {
	return actor === null ? answeredBy === 'Daniel via Hub' : trackerReviewer(actor) !== null;
}

function resolveUpstreamId(sql: SqlStorage, ref: string): string | undefined {
	const rows = sql
		.exec<{ id: string }>(
			`SELECT id FROM items
			WHERE id LIKE ? || '%'
			AND json_extract(state, '$.deleted') IS NOT 1
			AND json_extract(state, '$.title') IS NOT NULL
			ORDER BY (id = ?) DESC LIMIT 2`,
			ref,
			ref
		)
		.toArray();
	const [first, second] = rows;
	if (!first) return undefined;
	return first.id === ref || !second ? first.id : undefined;
}

function waitRef(state: Record<string, unknown>): string | undefined {
	const structured = stringOrNull(state.blocked_on)?.toLowerCase();
	if (structured) return structured;
	const reason = stringOrNull(state.blocked_reason) ?? '';
	return leadingWait.exec(reason)?.[1].toLowerCase();
}

function parseItem(row: ApprovalItemRow): ParsedApprovalItem {
	const clocks = safeJsonRecord(row.clocks);
	return {
		id: row.id,
		state: safeJsonRecord(row.state),
		clocks: Object.fromEntries(
			Object.entries(clocks).filter(
				(entry): entry is [string, string] => typeof entry[1] === 'string'
			)
		),
		updatedAt: row.updated_at
	};
}

function isDeleted(state: Record<string, unknown>): boolean {
	return state.deleted === 1 || state.deleted === true;
}
