// @harness-uid u_jkomno4o5u
import type {
	LandingDecision,
	LandingRequest,
	ReplayRequest,
	ReplayFreeze,
	Entry
} from './trackerLandingQueue.types';
import { observeTrackerWait } from '../tracker-native-runtime-service/trackerHostWatchdogAlerts';
import { z } from 'zod';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import { trackerEmberLandingReview } from './trackerEmberLandingReview';
import { TrackerHubInputError } from './TrackerHubInputError';
import {
	lookupLandingReceipt,
	receiptSchema,
	recordLandingReceipt
} from './trackerLandingReceipts';
import type { TrackerWatchdogAlert } from '../tracker-native-runtime-service/trackerHostWatchdog.types';

const sha = z.string().regex(/^[a-f0-9]{40}$/);
export const checkReceipt = z.object({
	base: sha,
	tree: sha,
	head: sha,
	mode: z.enum(['focused', 'release']),
	host: z.string().min(1),
	checkCount: z.int().positive(),
	requestId: z.string().max(120).optional(),
	recordedAt: z.int().nonnegative()
});
const request = z.strictObject({
	ticket: z.uuid(),
	id: z
		.string()
		.regex(/^[a-z0-9-]{1,80}$/i)
		.optional(),
	repo: z
		.string()
		.regex(/^[\w.-]+\/[\w.-]+$/)
		.max(200)
});
export const mergeRequest = request.extend({
	action: z.enum([
		'wait',
		'renew',
		'authorize',
		'release',
		'inspect',
		'lookup-receipt',
		'record-receipt'
	]),
	pr: z.int().positive().optional(),
	base: sha.optional(),
	head: sha.optional(),
	tree: sha.optional(),
	mode: z.enum(['focused', 'release']).optional(),
	checkCount: z.int().positive().optional(),
	requestId: z.string().max(120).optional()
});
export const replayRequest = request.extend({
	action: z.enum(['freeze', 'thaw']),
	id: z.string().regex(/^[a-z0-9-]{1,80}$/i),
	base: sha
});
export const landingRequest = z.union([mergeRequest, replayRequest]);
export const landingDecision = z.object({
	allowed: z.boolean(),
	holders: z.array(z.string()).optional(),
	reason: z.string(),
	freezeTicket: z.uuid().optional(),
	pinned: z.object({ ticket: z.uuid(), base: sha, head: sha }).nullish(),
	receipt: checkReceipt.nullish()
});
const schema = `CREATE TABLE IF NOT EXISTS tracker_landing_queue (
position INTEGER PRIMARY KEY AUTOINCREMENT, ticket TEXT NOT NULL UNIQUE, id TEXT NOT NULL,
node TEXT NOT NULL, repo TEXT NOT NULL, pr INTEGER NOT NULL, phase TEXT NOT NULL,
touched INTEGER NOT NULL, base TEXT, head TEXT);
CREATE INDEX IF NOT EXISTS tracker_landing_repo ON tracker_landing_queue(repo,position);`;
const replaySchema = `CREATE TABLE IF NOT EXISTS tracker_replay_freezes (
repo TEXT PRIMARY KEY, id TEXT NOT NULL, ticket TEXT NOT NULL, base TEXT NOT NULL,
frozen_at INTEGER NOT NULL);`;
const ticketLifetime = 120_000;
export const trackerReplayFreezeAlertKind = 'replay-freeze';
const replayAlertAfter = 75 * 60_000;

/** Expire waiting/checking callers. A merge in flight retains its slot across restarts and outages. */
export function trackerLandingAuthority(
	store: TrackerPersistenceService,
	now: () => number = Date.now
) {
	store.database.exec(schema + replaySchema);
	store.database.exec(receiptSchema);
	return (input: unknown, node: string): LandingDecision => {
		const parsed = landingRequest.safeParse(input);
		if (!parsed.success || !/^[\w.-]{1,80}$/.test(node) || !validActionFields(parsed.data))
			throw new TrackerHubInputError(400, 'invalid Tracker landing request');
		const req = { ...parsed.data, repo: parsed.data.repo.toLowerCase() };
		const time = now();
		const decision = store.commitLocal<LandingDecision>(() =>
			req.action === 'freeze' || req.action === 'thaw'
				? changeFreeze(store.database, req, time)
				: advance(store.database, req, node, time)
		);
		if (req.action === 'wait')
			observeTrackerWait(
				store,
				{
					id: req.id!,
					stage: 'landing queue',
					identity: req.ticket,
					holders: decision.holders,
					reason: decision.reason
				},
				time
			);
		return decision;
	};
}

function validActionFields(req: LandingRequest | ReplayRequest): boolean {
	if (req.action === 'freeze' || req.action === 'thaw') return Boolean(req.id);
	if (req.action === 'lookup-receipt' || req.action === 'record-receipt') return true;
	return Boolean(req.id && req.pr);
}

function advance(
	db: TrackerPersistenceService['database'],
	req: LandingRequest,
	node: string,
	time: number
) {
	if (req.action === 'lookup-receipt') return lookupLandingReceipt(db, req);
	if (req.action === 'record-receipt') return recordLandingReceipt(db, req, node, time);
	db.prepare("DELETE FROM tracker_landing_queue WHERE phase != 'merging' AND touched < ?").run(
		time - ticketLifetime
	);
	if (req.action === 'inspect') return inspectSlot(db, req, node);
	const entry = db
		.prepare('SELECT * FROM tracker_landing_queue WHERE ticket = ?')
		.get(req.ticket) as Entry | undefined;
	if (entry && !ownsTicket(entry, req, node))
		return verdict(false, 'landing ticket belongs to another request');
	if (req.action === 'release') {
		db.prepare('DELETE FROM tracker_landing_queue WHERE ticket = ?').run(req.ticket);
		return verdict(true, 'landing slot released');
	}
	const freeze = readFreeze(db, req.repo);
	if (freeze) return verdict(false, `Landing frozen by ${freeze.id} at ${freeze.base}`);
	return takePosition(db, req, { node, time }, entry);
}

function readFreeze(db: TrackerPersistenceService['database'], repo: string) {
	return db.prepare('SELECT * FROM tracker_replay_freezes WHERE repo = ?').get(repo) as
		| ReplayFreeze
		| undefined;
}

function changeFreeze(db: TrackerPersistenceService['database'], req: ReplayRequest, time: number) {
	const frozen = readFreeze(db, req.repo);
	if (frozen && (frozen.id !== req.id || frozen.base !== req.base))
		return verdict(false, `Landing frozen by ${frozen.id} at ${frozen.base}`);
	if (req.action === 'thaw') {
		if (!frozen) return verdict(true, 'Repository landings are already open');
		if (frozen.ticket !== req.ticket) return verdict(false, 'The replay ticket has changed');
		db.prepare('DELETE FROM tracker_replay_freezes WHERE repo = ?').run(req.repo);
		return replayVerdict(req, 'Repository landings reopened');
	}
	if (frozen)
		return {
			result: {
				allowed: true,
				reason: `Repository landings already frozen at ${frozen.base}`,
				freezeTicket: frozen.ticket
			}
		};
	if (!db.prepare('SELECT 1 FROM items WHERE id = ? AND deleted = 0').get(req.id))
		return verdict(false, 'Waiting for the replay item on the Tracker hub');
	if (
		db
			.prepare("SELECT 1 FROM tracker_landing_queue WHERE repo = ? AND phase = 'merging'")
			.get(req.repo)
	)
		return verdict(false, 'A merge is in flight or awaiting reconciliation');
	db.prepare(
		'INSERT INTO tracker_replay_freezes(repo,id,ticket,base,frozen_at) VALUES(?,?,?,?,?)'
	).run(req.repo, req.id, req.ticket, req.base, time);
	return replayVerdict(req, 'Repository landings frozen');
}

function replayVerdict(req: ReplayRequest, reason: string) {
	return {
		result: {
			allowed: true,
			reason: `${reason} for ${req.repo} at ${req.base}`,
			...(req.action === 'freeze' && { freezeTicket: req.ticket })
		},
		operation: { itemId: req.id, fields: { 'note+': `${reason} for ${req.repo} at ${req.base}` } }
	};
}

/** The Hub reports elapsed freeze time even while the replay is still making progress. */
export function trackerReplayFreezeAlerts(store: TrackerPersistenceService, now: () => number) {
	store.database.exec(replaySchema);
	const overdue = store.database.prepare(
		'SELECT * FROM tracker_replay_freezes WHERE frozen_at <= ? ORDER BY frozen_at, repo'
	);
	return (): TrackerWatchdogAlert[] =>
		(overdue.all(now() - replayAlertAfter) as unknown as ReplayFreeze[]).map((freeze) => ({
			id: `${store.node}:replay-freeze:${freeze.ticket}`,
			kind: trackerReplayFreezeAlertKind,
			item_id: freeze.id,
			host: store.node,
			at: freeze.frozen_at + replayAlertAfter,
			identity: freeze.ticket,
			reason: `${freeze.repo} has been frozen for release replay for 75 minutes at ${freeze.base}. Check whether promotion and cleanup can finish within two hours.`
		}));
}

function takePosition(
	db: TrackerPersistenceService['database'],
	req: LandingRequest,
	{ node, time }: { node: string; time: number },
	entry?: Entry
) {
	if (!entry && req.action !== 'wait') return verdict(false, 'landing ticket expired');
	if (!db.prepare('SELECT 1 FROM items WHERE id = ? AND deleted = 0').get(req.id!))
		return verdict(false, 'waiting for the item on the Tracker hub');
	if (!entry) {
		db.prepare(
			"DELETE FROM tracker_landing_queue WHERE phase = 'waiting' AND repo = ? AND pr = ?"
		).run(req.repo, req.pr!);
		db.prepare(
			"INSERT INTO tracker_landing_queue(ticket,id,node,repo,pr,phase,touched) VALUES(?,?,?,?,?,'waiting',?)"
		).run(req.ticket, req.id!, node, req.repo, req.pr!, time);
	}
	db.prepare('UPDATE tracker_landing_queue SET touched = ? WHERE ticket = ?').run(time, req.ticket);
	return grantFirst(db, req, node);
}

function grantFirst(db: TrackerPersistenceService['database'], req: LandingRequest, node: string) {
	const first = db
		.prepare('SELECT * FROM tracker_landing_queue WHERE repo = ? ORDER BY position LIMIT 1')
		.get(req.repo) as Entry;
	if (first.ticket !== req.ticket)
		return {
			result: {
				allowed: false,
				holders: [first.id],
				reason: `queued behind ${first.repo}#${first.pr} (${first.id}, ${first.node})`
			}
		};
	if (req.action === 'wait' || req.action === 'renew')
		return verdict(
			first.phase !== 'merging',
			first.phase === 'merging' ? 'merge already authorized' : 'first in repository queue'
		);
	if (!req.base || !req.head || first.phase === 'merging')
		return verdict(false, 'merge authorization requires a fresh checked base and head');
	const review = trackerEmberLandingReview(db, req, node);
	if (review) return verdict(false, review);
	db.prepare("UPDATE tracker_landing_queue SET phase='merging', base=?, head=? WHERE ticket=?").run(
		req.base,
		req.head,
		req.ticket
	);
	const result = { allowed: true, reason: 'exact landing candidate authorized' };
	return {
		result,
		operation: {
			itemId: req.id!,
			fields: {
				'note+': `Landing ${req.repo}#${req.pr} on ${req.base} at checked head ${req.head} (${node})`
			}
		}
	};
}

function verdict(allowed: boolean, reason: string) {
	return { result: { allowed, reason } };
}

function ownsTicket(entry: Entry, req: LandingRequest, node: string) {
	return (
		entry.id === req.id && entry.pr === req.pr && entry.repo === req.repo && entry.node === node
	);
}

function inspectSlot(db: TrackerPersistenceService['database'], req: LandingRequest, node: string) {
	const pinned = db
		.prepare(
			"SELECT ticket,base,head FROM tracker_landing_queue WHERE phase='merging' AND repo=? AND pr=? AND node=? AND id=?"
		)
		.get(req.repo, req.pr!, node, req.id!) as LandingDecision['pinned'];
	return {
		result: {
			allowed: Boolean(pinned),
			reason: pinned
				? 'Merge awaiting reconciliation'
				: 'No pending merge for this item on this computer',
			pinned: pinned ?? undefined
		}
	};
}
