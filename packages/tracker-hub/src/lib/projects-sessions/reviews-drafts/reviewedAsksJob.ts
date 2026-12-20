import {
	canReadDecisions,
	decisionRecord,
	parseChiefReview,
	planReviewedAsk,
	verifyPublishedAsk
} from '../../../../../hub/src/lib/factories/DecisionsServerFactory.review';
import type { TrackerHubOperation } from '../../../models/projects-sessions/TrackerHub.types';
import { lisbonSendWindowStart, nextLisbonWindowOpen } from './lisbonSendWindow';
import type {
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
	const owner = deps.owner ?? 'worker';
	const current = deps.fence.ownerOf('reviews');
	if (
		current.owner !== owner ||
		!canReadDecisions({ actor: deps.holder, authorizedScope: deps.store.dbId }) ||
		!Number.isFinite(new Date(now).getTime())
	)
		return { skipped: 'fence-denied', published: [], rejected: [] };
	if (lisbonSendWindowStart(now) === null)
		return {
			skipped: 'quiet-hours',
			nextWindowAt: nextLisbonWindowOpen(now),
			published: [],
			rejected: []
		};

	const { approved, rejected } = scanReviewCandidates(deps.sql);
	if (approved.length === 0) return { published: [], rejected };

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
	const state = decisionRecord(row.state);
	if (!state || isHiddenItem(state)) return;
	const raw = state.chief_review;
	if (raw == null) {
		if (hasUnreviewedDraftFlag(state)) rejected.push({ itemId: row.id, reason: 'unreviewed' });
		return;
	}
	const review = parseChiefReview(raw);
	if (!review || hasUnreviewedDraftFlag(state))
		return void rejected.push({ itemId: row.id, reason: 'invalid-review' });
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

	const now = deps.now();
	const scope = { actor: deps.holder, authorizedScope: deps.store.dbId };
	const intent = planReviewedAsk(scope, candidate, now);
	if (!intent) return { itemId: candidate.itemId, reason: 'invalid-review' };
	const opId = intent.operationId;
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

	const hlc = nextMonotonicHlc(now, latest.clocks, deps.store.node);
	const operation: TrackerHubOperation = {
		op_id: opId,
		item_id: candidate.itemId,
		fields: { ...candidate.review.fields, chief_review: null, chief_answer: null },
		hlc,
		node: deps.store.node,
		actor: candidate.review.actor ?? null
	};
	const applied = deps.store.applyOps([operation]);
	if (applied !== 1) return { itemId: candidate.itemId, reason: 'duplicate' };
	const row = deps.sql
		.exec<ItemRow>('SELECT id, state, clocks FROM items WHERE id = ?', operation.item_id)
		.toArray()[0];
	if (
		!row ||
		!verifyPublishedAsk(intent, operation, row, {
			actor: deps.holder,
			authorizedScope: deps.store.dbId
		})
	)
		return { itemId: candidate.itemId, reason: 'changed' };
	return { itemId: candidate.itemId, generation: candidate.review.generation, opId, hlc };
}

function readItemReviewState(
	sql: SqlStorage,
	itemId: string
): { rawReview: string; clocks: Readonly<Record<string, string>> } | null {
	const row = sql
		.exec<ItemRow>('SELECT id, state, clocks FROM items WHERE id = ?', itemId)
		.toArray()[0];
	const state = row ? decisionRecord(row.state) : null;
	if (!state || isHiddenItem(state) || hasUnreviewedDraftFlag(state) || state.chief_review == null)
		return null;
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

function parseJsonRecord(text: string): Record<string, string> {
	const obj = decisionRecord(text);
	if (!obj) return {};
	return Object.fromEntries(
		Object.entries(obj).filter((entry): entry is [string, string] => typeof entry[1] === 'string')
	);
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
