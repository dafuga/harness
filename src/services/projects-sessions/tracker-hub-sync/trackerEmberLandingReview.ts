// @harness-uid u_jkomno4o5u
import type { SqliteDatabase } from '../../../core/development-tooling/sqliteTypes';
import { submittedTitleSql } from '../../../repositories/projects-sessions/tracker-operation-repository/localTrackerOperation';
import { TrackerRunReadRepository } from '../../../repositories/projects-sessions/TrackerRunReadRepository';
import { trackerPullLandingWork } from '../../../utils/agents-providers/trackerMapEmberRoute';
import type { LandingRequest } from './trackerLandingQueue.types';

type LandingHead = { id: string; repo: string; pr: number; head: string };

/** Check the exact rebased head against independent, completed Sol review run history. */
export function trackerEmberLandingReview(
	db: SqliteDatabase,
	{ id, repo, pr, head }: LandingRequest,
	node: string
): string | undefined {
	if (!id || !pr || !head) return undefined;
	const runs = new TrackerRunReadRepository(db, node);
	const pull = { id, repo, pr, head };
	if (!hasEmberWork(db, runs, pull)) return undefined;
	const title = `Sol review for ${repo}#${pr} at ${head}`;
	const candidates = db
		.prepare(
			`SELECT id FROM items i WHERE title LIKE 'Sol review for %' AND
			${submittedTitleSql('i')} = ? COLLATE NOCASE AND status = 'done' AND deleted = 0`
		)
		.all(title) as { id: string }[];
	const passed = candidates.some(({ id: reviewId }) => isSolReviewRun(runs, reviewId));
	return passed ? undefined : `Waiting for an independent gpt-6.2-sol:medium pass: ${title}`;
}

function isSolReviewRun(runs: TrackerRunReadRepository, itemId: string) {
	const review = runs.list({ itemId }).at(-1);
	return (
		review?.state === 'finished' &&
		review.outcome === 'done' &&
		review.model === 'gpt-6.2-sol' &&
		review.cli === 'codex' &&
		review.effort === 'medium'
	);
}

function hasEmberWork(db: SqliteDatabase, runs: TrackerRunReadRepository, pull: LandingHead) {
	const { id, repo, pr } = pull;
	// A separate landing item can refer to an Ember-authored PR through its source item's note.
	const registration = `Ember pull request: https://github.com/${repo}/pull/${pr}`;
	const authors = db
		.prepare(
			`SELECT DISTINCT item_id FROM item_notes
			 WHERE instr(lower(text), 'ember pull request: https://github.com/') = 1
			   AND text = ? COLLATE NOCASE`
		)
		.all(registration) as { item_id: string }[];
	if (authors.some(({ item_id }) => ranEmber(runs, item_id))) return true;
	const item = db
		.prepare(`SELECT ${submittedTitleSql('i')} AS title FROM items i WHERE id = ?`)
		.get(id) as { title?: string } | undefined;
	return !trackerPullLandingWork(item?.title ?? '') && ranEmber(runs, id);
}

function ranEmber(runs: TrackerRunReadRepository, itemId: string) {
	return runs
		.list({ itemId })
		.some(({ model, started_at }) => model === 'muse-ember-1.1' && started_at != null);
}
