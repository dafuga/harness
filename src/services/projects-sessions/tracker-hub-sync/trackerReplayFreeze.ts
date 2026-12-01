// @harness-uid u_jkomno4o5u
import { z } from 'zod';
import type { ReplayRequest, ReplayFreeze } from './trackerLandingQueue.types';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import type { TrackerWatchdogAlert } from '../tracker-native-runtime-service/trackerHostWatchdog.types';

const sha = z.string().regex(/^[a-f0-9]{40}$/);
export const replayRequest = z.strictObject({
	action: z.enum(['freeze', 'thaw']),
	ticket: z.uuid(),
	id: z.string().regex(/^[a-z0-9-]{1,80}$/i),
	repo: z
		.string()
		.regex(/^[\w.-]+\/[\w.-]+$/)
		.max(200),
	base: sha
});

export const replaySchema = `CREATE TABLE IF NOT EXISTS tracker_replay_freezes (
repo TEXT PRIMARY KEY, id TEXT NOT NULL, ticket TEXT NOT NULL, base TEXT NOT NULL,
frozen_at INTEGER NOT NULL);`;
export const trackerReplayFreezeAlertKind = 'replay-freeze';
const replayAlertAfter = 75 * 60_000;

export function readFreeze(db: TrackerPersistenceService['database'], repo: string) {
	return db.prepare('SELECT * FROM tracker_replay_freezes WHERE repo = ?').get(repo) as
		| ReplayFreeze
		| undefined;
}

export function changeFreeze(
	db: TrackerPersistenceService['database'],
	req: ReplayRequest,
	time: number
) {
	const frozen = readFreeze(db, req.repo);
	if (frozen && (frozen.id !== req.id || frozen.base !== req.base))
		return freezeVerdict(false, `Landing frozen by ${frozen.id} at ${frozen.base}`);
	if (req.action === 'thaw') return thawFreeze(db, req, frozen);
	if (frozen)
		return {
			result: {
				allowed: true,
				reason: `Repository landings already frozen at ${frozen.base}`,
				freezeTicket: frozen.ticket
			}
		};
	if (!db.prepare('SELECT 1 FROM items WHERE id = ? AND deleted = 0').get(req.id))
		return freezeVerdict(false, 'Waiting for the replay item on the Tracker hub');
	if (
		db
			.prepare("SELECT 1 FROM tracker_landing_queue WHERE repo = ? AND phase = 'merging'")
			.get(req.repo)
	)
		return freezeVerdict(false, 'A merge is in flight or awaiting reconciliation');
	db.prepare(
		'INSERT INTO tracker_replay_freezes(repo,id,ticket,base,frozen_at) VALUES(?,?,?,?,?)'
	).run(req.repo, req.id, req.ticket, req.base, time);
	return replayVerdict(req, 'Repository landings frozen');
}

function thawFreeze(
	db: TrackerPersistenceService['database'],
	req: ReplayRequest,
	frozen: ReplayFreeze | undefined
) {
	if (!frozen) return freezeVerdict(true, 'Repository landings are already open');
	if (frozen.ticket !== req.ticket) return freezeVerdict(false, 'The replay ticket has changed');
	db.prepare('DELETE FROM tracker_replay_freezes WHERE repo = ?').run(req.repo);
	return replayVerdict(req, 'Repository landings reopened');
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

function freezeVerdict(allowed: boolean, reason: string) {
	return { result: { allowed, reason } };
}
