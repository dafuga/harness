// @harness-uid u_k7x9q2w8pb
import { recordWatchdogAlert } from '../tracker-native-runtime-service/trackerHostWatchdogAlerts';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import {
	landingFailureExists,
	lookupLandingFailure,
	recordLandingFailure
} from './trackerLandingReceipts';
import type { LandingFailureReceipt } from './trackerLandingReceipts';
import type { LandingDecision, LandingRequest, ReplayRequest } from './trackerLandingQueue.types';

export const short = (id: string): string => id.slice(0, 12);

/** Field requirements per landing action; replay freeze/thaw only need an item id. */
export function validLandingFields(req: LandingRequest | ReplayRequest): boolean {
	if (req.action === 'freeze' || req.action === 'thaw') return Boolean(req.id);
	const landing = req as LandingRequest;
	if (landing.action === 'lookup-receipt' || landing.action === 'record-receipt') return true;
	if (landing.action === 'lookup-failure') return Boolean(landing.head);
	if (landing.action === 'record-failure') return hasFailureFields(landing);
	return Boolean(landing.id && landing.pr);
}

/** Whether a record-failure request carries every receipt field the hub stores. */
export function hasFailureFields(req: LandingRequest): boolean {
	return Boolean(
		req.id && req.pr && req.base && req.head && req.runnerRevision && req.prerequisite
	);
}

/**
 * Resolve a failing prerequisite ref to its accountable owner. An ignored item
 * is retired, never a live prerequisite: Chief of Staff owns clearing it.
 */
export function resolveLandingPrerequisite(
	db: TrackerPersistenceService['database'],
	ref: string
): { prerequisiteStatus: LandingFailureReceipt['prerequisiteStatus']; owner: string } {
	const key = ref.trim().toLowerCase();
	const rows = db
		.prepare(
			`SELECT id, status, owner FROM items
			WHERE deleted = 0 AND title IS NOT NULL AND id >= ? AND id < ? LIMIT 2`
		)
		.all(key, `${key}\uffff`) as { id: string; status: string; owner: string | null }[];
	if (rows.length !== 1) return { prerequisiteStatus: 'missing', owner: 'Chief of Staff' };
	if (rows[0].status === 'ignored')
		return { prerequisiteStatus: 'ignored', owner: 'Chief of Staff' };
	const owner = rows[0].owner?.trim() ?? '';
	return { prerequisiteStatus: 'live', owner: owner === '' ? 'Chief of Staff' : owner };
}

/** Page Chief of Staff once per distinct terminal failure; the durable receipt stays after the run exits. */
export function alertLandingFailure(
	store: TrackerPersistenceService,
	failure: LandingFailureReceipt,
	time: number
) {
	const prerequisiteNote =
		failure.prerequisiteStatus === 'ignored'
			? `prerequisite ${failure.prerequisite} is ignored and not a live prerequisite`
			: `prerequisite ${failure.prerequisite} (${failure.prerequisiteStatus})`;
	const reason =
		`Landing ${failure.repo}#${failure.pr} failed terminally on ${failure.host} ` +
		`(runner ${short(failure.runnerRevision)}): candidate ${short(failure.head)} ` +
		`blocked by ${prerequisiteNote}. Owner: ${failure.owner}. ${failure.detail} ` +
		`Item ${failure.itemId.slice(0, 6)} stays in its PR wait; update the runner or ` +
		`prerequisite, then re-run tracker land ${failure.itemId.slice(0, 6)} ${failure.pr}.`;
	recordWatchdogAlert(
		store,
		{
			itemId: failure.itemId,
			kind: 'landing-failure',
			key: `${failure.itemId}:landing-failure`,
			reason,
			identity: `${failure.repo}:${failure.pr}:${failure.head}:${failure.prerequisite}`
		},
		time
	);
}

/** True only for the first recording of this exact terminal failure. */
export function firstLandingFailure(
	store: TrackerPersistenceService,
	req: LandingRequest | ReplayRequest
): boolean {
	if (req.action !== 'record-failure') return false;
	return !landingFailureExists(store.database, {
		repo: req.repo,
		pr: req.pr!,
		head: req.head!,
		prerequisite: req.prerequisite!
	});
}

/** Why authorize must refuse this candidate, when a terminal failure receipt exists for it. */
export function landingFailureRefusal(
	db: TrackerPersistenceService['database'],
	repo: string,
	head: string
): string | undefined {
	const failure = lookupLandingFailure(db, repo, head);
	if (!failure) return undefined;
	return (
		`Landing candidate ${short(head)} has a terminal check failure ` +
		`(prerequisite ${failure.prerequisite}, owner ${failure.owner}); ` +
		'fix the gate or update the runner, then resubmit'
	);
}

/** Serve lookup-failure and record-failure requests against the durable failure table. */
export function landingFailureDecision(
	db: TrackerPersistenceService['database'],
	req: LandingRequest,
	node: string,
	time: number
): { result: LandingDecision } {
	if (req.action === 'lookup-failure') {
		const failure = lookupLandingFailure(db, req.repo, req.head!);
		return {
			result: failure
				? { allowed: true, reason: `landing failure recorded from ${failure.host}`, failure }
				: { allowed: false, reason: 'no landing failure recorded for this candidate' }
		};
	}
	const resolved = resolveLandingPrerequisite(db, req.prerequisite!);
	const recorded = recordLandingFailure(
		db,
		{
			repo: req.repo,
			pr: req.pr!,
			head: req.head!,
			base: req.base,
			host: node,
			runnerRevision: req.runnerRevision!,
			prerequisite: req.prerequisite!,
			...resolved,
			detail: (req.detail ?? '').slice(0, 600),
			itemId: req.id!
		},
		time
	);
	return { result: { ...recorded.result, failure: recorded.receipt } };
}
