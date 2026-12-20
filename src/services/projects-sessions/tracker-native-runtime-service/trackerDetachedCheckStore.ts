// @harness-uid u_bl6xl2h4a3
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import {
	detachedCheckBlockReason,
	ensureDetachedCheckSchema,
	getDetachedCheck,
	parseDetachedCheckHandoff
} from './trackerDetachedChecks';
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

function validated(input: DetachedCheckInput, now: number) {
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
	const reason =
		trimmed(input.reason) ??
		detachedCheckBlockReason({
			requestId,
			pr: input.pr,
			owner,
			verificationOnly: input.verificationOnly
		});
	const verificationOnly =
		input.verificationOnly ?? parseDetachedCheckHandoff(reason)?.verificationOnly ?? false;
	return {
		owner,
		requestId,
		head,
		reason,
		verificationOnly,
		recheckAt: input.recheckAt ?? now + 2 * hour
	};
}

function prerequisitesText(input: DetachedCheckInput, valid: ReturnType<typeof validated>): string {
	return [
		`shared check ${valid.requestId}`,
		trimmed(input.queueHost) ?? '',
		input.pr ? `PR #${input.pr}` : '',
		valid.head ? `at ${valid.head}` : '',
		trimmed(input.githubRun) ? `GitHub ${trimmed(input.githubRun)}` : 'GitHub checks pending',
		valid.verificationOnly
			? `owner ${valid.owner} receives the verification result; no merge authority`
			: `owner ${valid.owner} owns merge readiness`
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
	const valid = validated(input, now);
	ensureDetachedCheckSchema(store.database);
	return store.commitLocal(() => {
		upsertDetachedCheck(store, {
			itemId: input.itemId,
			owner: valid.owner,
			repo: trimmed(input.repo)?.toLowerCase() ?? null,
			pr: input.pr ?? null,
			head: valid.head,
			verificationOnly: valid.verificationOnly,
			requestId: valid.requestId,
			queueHost: trimmed(input.queueHost) ?? store.node,
			queueHome: trimmed(input.queueHome) ?? null,
			githubRun: trimmed(input.githubRun) ?? null,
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
	verificationOnly: boolean;
	requestId: string;
	queueHost: string | null;
	queueHome: string | null;
	githubRun: string | null;
	recheckAt: number | null;
	now: number;
}

function upsertDetachedCheck(store: TrackerPersistenceService, row: UpsertRow) {
	store.database
		.prepare(
			`INSERT INTO tracker_detached_checks(
				item_id, owner, repo, pr, head, verification_only, request_id, queue_host, queue_home, github_run,
				state, recheck_at, last_wakeup_key, last_alert_key, created_at, updated_at
			) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'waiting', ?, NULL, NULL, ?, ?)
			ON CONFLICT(item_id) DO UPDATE SET
				owner = excluded.owner, repo = coalesce(excluded.repo, tracker_detached_checks.repo),
				pr = coalesce(excluded.pr, tracker_detached_checks.pr),
				head = coalesce(excluded.head, tracker_detached_checks.head),
				verification_only = excluded.verification_only,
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
			row.verificationOnly ? 1 : 0,
			row.requestId,
			row.queueHost,
			row.queueHome,
			row.githubRun,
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
			`SELECT id, blocked_reason, blocked_owner, owner, repo FROM items
			WHERE deleted = 0 AND title IS NOT NULL AND title NOT LIKE 'Retro: %' AND status = 'blocked'
			AND blocked_reason LIKE '%shared%check%'`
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
	const existing = getDetachedCheck(store.database, row.id);
	if (existing?.request_id === parsed.requestId && existing.state !== 'cleared') return existing;
	upsertDetachedCheck(store, {
		itemId: row.id,
		owner: parsed.owner ?? trimmed(row.blocked_owner) ?? trimmed(row.owner) ?? 'Chief of Staff',
		repo: row.repo,
		pr: parsed.pr ?? null,
		head: parsed.head ?? null,
		verificationOnly: parsed.verificationOnly === true,
		requestId: parsed.requestId,
		queueHost: store.node,
		queueHome: null,
		githubRun: null,
		recheckAt: now + 2 * hour,
		now
	});
	return getDetachedCheck(store.database, row.id);
}
