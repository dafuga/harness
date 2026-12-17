import type { TrackerHubOperation } from '../../../models/projects-sessions/TrackerHub.types';
import { lisbonSendWindowStart, nextLisbonWindowOpen } from './lisbonSendWindow';
import type {
	ChiefReviewRecord,
	ItemRow,
	PublishedAskReview,
	RejectedAskReview,
	ReviewCandidate,
	ReviewedAsksDeps,
	ReviewedAsksTickResult
} from './reviewedAsksJob.types';

/** Publish approved asks once the Lisbon send window is open, fenced by the 'reviews' job lease. */
export function publishApprovedAsks(deps: ReviewedAsksDeps): ReviewedAsksTickResult {
	const now = deps.now();
	if (lisbonSendWindowStart(now) === null)
		return {
			skipped: 'quiet-hours',
			nextWindowAt: nextLisbonWindowOpen(now),
			published: [],
			rejected: []
		};

	const { approved, rejected } = scanReviewCandidates(deps.sql);
	if (approved.length === 0) return { published: [], rejected };

	const owner = deps.owner ?? 'worker';
	const current = deps.fence.ownerOf('reviews');
	const lease = deps.fence.fence({
		job: 'reviews',
		action: 'acquire',
		generation: current.generation,
		operation: `acquire:reviews:${deps.holder}:${now}`,
		holder: deps.holder,
		owner,
		db_id: deps.store.dbId,
		cursor: deps.store.maxSeq()
	});
	if (!lease.allowed) {
		return { skipped: 'fence-denied', generation: lease.generation, published: [], rejected };
	}

	const published: PublishedAskReview[] = [];
	try {
		for (const candidate of approved) {
			const outcome = publishOneCandidate(deps, candidate, lease.generation, owner);
			if ('opId' in outcome) published.push(outcome);
			else rejected.push(outcome);
		}
	} finally {
		deps.fence.fence({
			job: 'reviews',
			action: 'release',
			generation: lease.generation,
			operation: `release:reviews:${deps.holder}:${lease.generation}`,
			holder: deps.holder,
			owner
		});
	}
	return { generation: lease.generation, published, rejected };
}

function scanReviewCandidates(sql: SqlStorage) {
	const rows = sql.exec<ItemRow>('SELECT id, state, clocks FROM items ORDER BY id').toArray();
	const approved: ReviewCandidate[] = [];
	const rejected: RejectedAskReview[] = [];
	for (const row of rows) classifyRow(row, approved, rejected);
	return { approved, rejected };
}

function classifyRow(
	row: ItemRow,
	approved: ReviewCandidate[],
	rejected: RejectedAskReview[]
): void {
	const state = parseJsonObject(row.state);
	if (!state || isHiddenItem(state)) return;
	const raw = state.chief_review;
	if (raw === undefined || raw === null) {
		if (hasUnreviewedDraftFlag(state)) rejected.push({ itemId: row.id, reason: 'unreviewed' });
		return;
	}
	const review = parseChiefReview(raw);
	if (!review) return void rejected.push({ itemId: row.id, reason: 'invalid-review' });
	if (review.mode === 'review')
		return void rejected.push({ itemId: row.id, reason: 'held-review' });
	if (review.mode === 'chief-only')
		return void rejected.push({ itemId: row.id, reason: 'held-chief-only' });
	approved.push({
		itemId: row.id,
		rawReview: typeof raw === 'string' ? raw : JSON.stringify(raw),
		review,
		clocks: parseJsonRecord(row.clocks)
	});
}

function publishOneCandidate(
	deps: ReviewedAsksDeps,
	candidate: ReviewCandidate,
	generation: number,
	owner: 'worker' | 'mac'
): PublishedAskReview | RejectedAskReview {
	const latest = readItemReviewState(deps.sql, candidate.itemId);
	if (!latest || latest.rawReview !== candidate.rawReview)
		return { itemId: candidate.itemId, reason: 'changed' };

	const opId = `review-publish:${candidate.itemId}:${candidate.review.generation}`;
	const record = deps.fence.fence({
		job: 'reviews',
		action: 'record',
		generation,
		operation: opId,
		holder: deps.holder,
		owner,
		result: JSON.stringify({ itemId: candidate.itemId, opId })
	});
	if (!record.allowed || record.duplicate) return { itemId: candidate.itemId, reason: 'duplicate' };

	const hlc = nextMonotonicHlc(deps.now(), latest.clocks, deps.store.node);
	const operation: TrackerHubOperation = {
		op_id: opId,
		item_id: candidate.itemId,
		fields: { ...candidate.review.fields, chief_review: null, chief_answer: null },
		hlc,
		node: deps.store.node,
		actor: candidate.review.actor ?? null
	};
	const applied = deps.store.applyOps([operation]);
	if (applied === 0) return { itemId: candidate.itemId, reason: 'duplicate' };
	return { itemId: candidate.itemId, generation: candidate.review.generation, opId, hlc };
}

function readItemReviewState(
	sql: SqlStorage,
	itemId: string
): { rawReview: string; clocks: Readonly<Record<string, string>> } | null {
	const row = sql
		.exec<ItemRow>('SELECT id, state, clocks FROM items WHERE id = ?', itemId)
		.toArray()[0];
	const state = row ? parseJsonObject(row.state) : null;
	if (!state || isHiddenItem(state) || state.chief_review == null) return null;
	const raw = state.chief_review;
	return {
		rawReview: typeof raw === 'string' ? raw : JSON.stringify(raw),
		clocks: parseJsonRecord(row.clocks)
	};
}

function isHiddenItem(state: Readonly<Record<string, unknown>>): boolean {
	return state.deleted === 1 || state.deleted === true || state.status === 'ignored';
}

function hasUnreviewedDraftFlag(state: Readonly<Record<string, unknown>>): boolean {
	return state.chief_review_pending === true || state.review_status === 'unreviewed';
}

const VALID_MODES = new Set(['approved', 'review', 'chief-only']);

function parseChiefReview(raw: unknown): ChiefReviewRecord | null {
	const parsed = typeof raw === 'string' ? parseJsonObject(raw) : asObject(raw);
	if (!parsed || typeof parsed.mode !== 'string' || !VALID_MODES.has(parsed.mode)) return null;
	const fields = asObject(parsed.fields);
	if (!fields || typeof parsed.generation !== 'string' || !parsed.generation.trim()) return null;
	return {
		mode: parsed.mode as ChiefReviewRecord['mode'],
		generation: parsed.generation,
		at: typeof parsed.at === 'string' ? parsed.at : '',
		actor: typeof parsed.actor === 'string' ? parsed.actor : null,
		fields
	};
}

function parseJsonObject(text: string): Record<string, unknown> | null {
	try {
		return asObject(JSON.parse(text));
	} catch {
		return null;
	}
}

function parseJsonRecord(text: string): Record<string, string> {
	const obj = parseJsonObject(text);
	if (!obj) return {};
	return Object.fromEntries(
		Object.entries(obj).filter((entry): entry is [string, string] => typeof entry[1] === 'string')
	);
}

function asObject(value: unknown): Record<string, unknown> | null {
	return value && typeof value === 'object' && !Array.isArray(value)
		? (value as Record<string, unknown>)
		: null;
}

/** Produce an HLC string strictly greater than every existing clock on the item. */
export function nextMonotonicHlc(
	now: number,
	clocks: Readonly<Record<string, string>>,
	node: string
): string {
	let maxMs = Math.max(0, Math.floor(now));
	let maxCounter = -1;
	for (const clock of Object.values(clocks)) {
		const match = /^(\d{15})-(\d{4})-/.exec(clock);
		if (!match) continue;
		const ms = Number.parseInt(match[1], 10);
		const counter = Number.parseInt(match[2], 10);
		if (ms > maxMs) {
			maxMs = ms;
			maxCounter = counter;
		} else if (ms === maxMs && counter > maxCounter) {
			maxCounter = counter;
		}
	}
	const counter = maxCounter >= 0 ? maxCounter + 1 : 0;
	return `${String(maxMs).padStart(15, '0')}-${String(counter).padStart(4, '0')}-${node}`;
}
