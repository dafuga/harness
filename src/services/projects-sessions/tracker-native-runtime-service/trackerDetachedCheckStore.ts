// @harness-uid u_bl6xl2h4a3
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import {
	detachedCheckBlockReason,
	ensureDetachedCheckSchema,
	getDetachedCheck,
	parseDetachedCheckHandoff
} from './trackerDetachedChecks';
import {
	addsPrerequisite,
	blockingNode,
	carriedPrerequisites,
	resolveReviewer,
	reviewerToken
} from './trackerDetachedReview';
import type { DetachedCheckInput, DetachedCheckRecord } from './trackerDetachedChecks.types';

const hour = 60 * 60_000;

function trimmed(value: string | null | undefined): string | undefined {
	const text = value?.trim();
	if (text) return text;
	return undefined;
}

function requiredTrimmed(value: string | null | undefined, error: string): string {
	const text = trimmed(value);
	if (!text) throw new TypeError(error);
	return text;
}

function pinnedHead(value: string | null | undefined): string | null {
	const head = trimmed(value)?.toLowerCase();
	if (!head) return null;
	if (!/^[a-f0-9]{40}$/.test(head))
		throw new TypeError('Detached check handoff requires a pinned head commit');
	return head;
}

function validated(store: TrackerPersistenceService, input: DetachedCheckInput, now: number) {
	const owner = requiredTrimmed(input.owner, 'Detached check handoff requires a tracked owner');
	const requestId = requiredTrimmed(
		input.requestId,
		'Detached check handoff requires a shared check request ID'
	).toLowerCase();
	if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(requestId))
		throw new TypeError('Detached check handoff requires a shared check request ID');
	if (input.pr != null && (!Number.isSafeInteger(input.pr) || input.pr <= 0))
		throw new TypeError('Detached check handoff requires a valid PR number');
	const head = pinnedHead(input.head);
	const reviewer =
		trimmed(input.reviewer) ??
		resolveReviewer(store.database, reviewerToken(input.reason ?? ''), owner);
	const reason =
		trimmed(input.reason) ?? detachedCheckBlockReason({ requestId, pr: input.pr, reviewer, owner });
	return { owner, requestId, head, reviewer, reason, recheckAt: input.recheckAt ?? now + 2 * hour };
}

function prerequisitesText(input: DetachedCheckInput, valid: ReturnType<typeof validated>): string {
	return [
		`shared check ${valid.requestId}`,
		trimmed(input.queueHost) ?? '',
		input.pr ? `PR #${input.pr}` : '',
		valid.head ? `at ${valid.head}` : '',
		trimmed(input.githubRun) ? `GitHub ${trimmed(input.githubRun)}` : 'GitHub checks pending',
		valid.reviewer ? `${valid.reviewer} review pending` : '',
		`owner ${valid.owner} owns merge readiness`
	]
		.filter(Boolean)
		.join(' ');
}

/** Record a detached-verification handoff and block the item on its retained prerequisites. */
export function recordDetachedCheckHandoff(
	store: TrackerPersistenceService,
	input: DetachedCheckInput,
	now: number = Date.now()
): DetachedCheckRecord {
	const valid = validated(store, input, now);
	ensureDetachedCheckSchema(store.database);
	return store.commitLocal(() => {
		upsertDetachedCheck(store, {
			itemId: input.itemId,
			owner: valid.owner,
			repo: trimmed(input.repo)?.toLowerCase() ?? null,
			pr: input.pr ?? null,
			head: valid.head,
			requestId: valid.requestId,
			queueHost: trimmed(input.queueHost) ?? store.node,
			queueHome: trimmed(input.queueHome) ?? null,
			githubRun: trimmed(input.githubRun) ?? null,
			reviewer: valid.reviewer,
			recheckAt: valid.recheckAt,
			now
		});
		return {
			result: getDetachedCheck(store.database, input.itemId)!,
			operation: {
				itemId: input.itemId,
				fields: {
					status: 'blocked',
					blocked_reason: valid.reason,
					'note+': `Detached verification handoff: ${prerequisitesText(input, valid)}.`
				}
			}
		};
	});
}

interface UpsertRow {
	itemId: string;
	owner: string;
	repo: string | null;
	pr: number | null;
	head: string | null;
	requestId: string;
	queueHost: string | null;
	queueHome: string | null;
	githubRun: string | null;
	reviewer: string | null;
	recheckAt: number | null;
	now: number;
}

function upsertDetachedCheck(store: TrackerPersistenceService, row: UpsertRow) {
	store.database
		.prepare(
			`INSERT INTO tracker_detached_checks(
				item_id, owner, repo, pr, head, request_id, queue_host, queue_home, github_run,
				reviewer, state, recheck_at, last_wakeup_key, last_alert_key, created_at, updated_at
			) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'waiting', ?, NULL, NULL, ?, ?)
			ON CONFLICT(item_id) DO UPDATE SET
				owner = excluded.owner, repo = coalesce(excluded.repo, tracker_detached_checks.repo),
				pr = coalesce(excluded.pr, tracker_detached_checks.pr),
				head = excluded.head, reviewer = excluded.reviewer,
				request_id = excluded.request_id, queue_host = excluded.queue_host,
				queue_home = excluded.queue_home, github_run = excluded.github_run,
				state = 'waiting', recheck_at = excluded.recheck_at,
				last_wakeup_key = NULL, last_alert_key = NULL, updated_at = excluded.updated_at`
		)
		.run(
			row.itemId,
			row.owner,
			row.repo,
			row.pr,
			row.head,
			row.requestId,
			row.queueHost,
			row.queueHome,
			row.githubRun,
			row.reviewer,
			row.recheckAt,
			row.now,
			row.now
		);
}

interface BlockedHandoffRow {
	id: string;
	blocked_reason: string | null;
	blocked_owner: string | null;
	owner: string | null;
	repo: string | null;
	blocked_recheck_at: string | null;
	clocks: string | null;
}

/**
 * Backfill structured records from canonical handoff block reasons so a free-text
 * `tracker block` still leaves monitored prerequisites behind.
 */
export function backfillDetachedChecks(
	store: TrackerPersistenceService,
	now: number = store.now()
): DetachedCheckRecord[] {
	ensureDetachedCheckSchema(store.database);
	const rows = store.database
		.prepare(
			`SELECT id, blocked_reason, blocked_owner, owner, repo, blocked_recheck_at, clocks
			FROM items
			WHERE deleted = 0 AND title IS NOT NULL AND title NOT LIKE 'Retro: %' AND status = 'blocked'
			AND blocked_reason LIKE '%shared check%'`
		)
		.all() as BlockedHandoffRow[];
	return rows.flatMap((row) => {
		const record = backfillRow(store, row, now);
		return record ? [record] : [];
	});
}

function backfillRow(
	store: TrackerPersistenceService,
	row: BlockedHandoffRow,
	now: number
): DetachedCheckRecord | undefined {
	const parsed = parseDetachedCheckHandoff(row.blocked_reason);
	if (!parsed) return undefined;
	const owner =
		[parsed.owner, trimmed(row.blocked_owner), trimmed(row.owner)].find(Boolean) ??
		'Chief of Staff';
	const reviewer = resolveReviewer(store.database, parsed.reviewer, owner);
	const existing = recordedWait(store, row.id, parsed.requestId);
	if (existing && !addsPrerequisite(existing, { ...parsed, reviewer })) return existing;
	upsertDetachedCheck(store, {
		itemId: row.id,
		owner,
		...carriedPrerequisites(parsed, reviewer, existing),
		repo: parsed.repo ?? row.repo,
		pr: parsed.pr ?? null,
		requestId: parsed.requestId,
		queueHost: existing?.queue_host ?? blockingNode(row.clocks) ?? store.node,
		githubRun: null,
		recheckAt: recheckTime(row.blocked_recheck_at, now),
		now
	});
	return getDetachedCheck(store.database, row.id);
}

function recordedWait(store: TrackerPersistenceService, itemId: string, requestId: string) {
	const stored = getDetachedCheck(store.database, itemId);
	return stored?.request_id === requestId && stored.state !== 'cleared' ? stored : undefined;
}

function recheckTime(value: string | null, now: number): number {
	const at = Date.parse(value ?? '');
	return at > now ? at : now + 2 * hour;
}
