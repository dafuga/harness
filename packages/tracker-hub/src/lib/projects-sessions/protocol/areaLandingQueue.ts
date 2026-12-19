import type { Landing, Slot } from './areaLanding.types';
import { checked, receipt, receiptSchema } from './areaLandingReceipts';

const schema =
	receiptSchema +
	`
 CREATE TABLE IF NOT EXISTS landing_queue(
 position INTEGER PRIMARY KEY AUTOINCREMENT,ticket TEXT UNIQUE NOT NULL,node TEXT NOT NULL,
 repo TEXT NOT NULL,id TEXT NOT NULL,pr INTEGER NOT NULL,touched INTEGER NOT NULL,
 phase TEXT NOT NULL,base TEXT,head TEXT);
 CREATE INDEX IF NOT EXISTS landing_order ON landing_queue(repo,phase,position);
`;

function denied(reason: string) {
	return { allowed: false, reason };
}

function inspect(sql: SqlStorage, r: Landing) {
	const pinned = sql
		.exec<{ ticket: string; base: string; head: string }>(
			`SELECT ticket,base,head FROM landing_queue
 WHERE phase='merging' AND repo=? AND id=? AND pr=? AND node=?`,
			r.repo,
			r.id!,
			r.pr!,
			r.node
		)
		.toArray()[0];
	return {
		allowed: Boolean(pinned),
		reason: pinned ? 'Merge awaiting reconciliation' : 'No pending merge',
		pinned
	};
}

function owns(slot: Slot, r: Landing) {
	return slot.node === r.node && slot.id === r.id && slot.pr === r.pr && slot.repo === r.repo;
}

function release(sql: SqlStorage, r: Landing, slot?: Slot) {
	// A writer may have moved the default branch. Require new checks before another authorization.
	if (slot?.phase === 'merging')
		sql.exec('UPDATE landing_checks SET generation=0 WHERE repo=? AND generation>0', r.repo);
	sql.exec("UPDATE landing_queue SET phase='closed' WHERE ticket=?", r.ticket);
	return { allowed: true, reason: 'Landing slot released' };
}

function reviewMissing(sql: SqlStorage, r: Landing) {
	const registration = 'Ember pull request: https://github.com/' + r.repo + '/pull/' + r.pr;
	const author = sql
		.exec(
			`SELECT 1 FROM review_runs WHERE ember=1 AND
 (item=? OR item IN
 (SELECT item_id FROM item_notes WHERE text=? COLLATE NOCASE)) LIMIT 1`,
			r.id!,
			registration
		)
		.toArray();
	if (!author.length) return false;
	const title = 'Sol review for ' + r.repo + '#' + r.pr + ' at ' + r.head;
	const review = sql
		.exec<{ payload: string }>(
			`SELECT payload FROM items i
 LEFT JOIN item_notes n ON n.item_id=i.id AND n.hlc=json_extract(i.clocks,'$.title')
 AND substr(n.text,1,16)='Original title: '
 CROSS JOIN review_runs r ON r.item=i.id
 CROSS JOIN runs h ON h.id=r.latest AND json_extract(h.payload,'$.item_id')=i.id
 WHERE coalesce(substr(n.text,17,instr(n.text || char(10) || char(10),char(10) || char(10))-17),
 json_extract(i.state,'$.title'))=? COLLATE NOCASE AND json_extract(i.state,'$.status')='done'
 AND NOT coalesce(json_extract(i.state,'$.deleted'),0)
 ORDER BY json_extract(payload,'$.started_at') DESC LIMIT 1`,
			title
		)
		.toArray()[0];
	if (!review) return true;
	const run = JSON.parse(review.payload);
	return (
		run.model !== 'gpt-6.2-sol' ||
		run.cli !== 'codex' ||
		run.effort !== 'medium' ||
		run.state !== 'finished' ||
		run.outcome !== 'done'
	);
}

function authorizationBlock(sql: SqlStorage, r: Landing) {
	if (!checked(sql, r)) return denied('Missing exact check for this ticket, base and head');
	if (sql.exec('SELECT 1 FROM review_backfill WHERE cursor<ceiling').toArray().length)
		return denied('Waiting for historical review checks to finish indexing');
	if (reviewMissing(sql, r)) return denied('Waiting for independent Sol review of this head');
}

function grant(sql: SqlStorage, r: Landing) {
	const first = sql
		.exec<Slot>(
			`SELECT * FROM landing_queue WHERE repo=? AND phase!='closed'
 ORDER BY position LIMIT 1`,
			r.repo
		)
		.one();
	if (first.ticket !== r.ticket)
		return { ...denied('Queued behind ' + first.id), holders: [first.id] };
	if (first.phase === 'merging') return denied('Merge already authorized');
	if (r.action !== 'authorize') return { allowed: true, reason: 'First in repository queue' };
	const blocked = authorizationBlock(sql, r);
	if (blocked) return blocked;
	sql.exec(
		"UPDATE landing_queue SET phase='merging',base=?,head=? WHERE ticket=?",
		r.base!,
		r.head!,
		r.ticket
	);
	const note =
		'Landing ' +
		r.repo +
		'#' +
		r.pr +
		' on ' +
		r.base +
		' at checked head ' +
		r.head +
		' (' +
		r.node +
		')';
	return { allowed: true, reason: 'Exact landing candidate authorized', fields: { 'note+': note } };
}

export function advanceLanding(sql: SqlStorage, r: Landing, now: number) {
	sql.exec(schema);
	if (r.action === 'inspect') return inspect(sql, r);
	sql.exec(
		"UPDATE landing_queue SET phase='closed' WHERE phase='waiting' AND touched<?",
		now - 120000
	);
	const slot = sql.exec<Slot>('SELECT * FROM landing_queue WHERE ticket=?', r.ticket).toArray()[0];
	if (!ownedCheck(sql, r)) return denied('Receipt belongs to another request');
	if (slot && !owns(slot, r)) return denied('Ticket belongs to another request');
	if (r.action === 'release') return release(sql, r, slot);
	if (slot?.phase === 'closed') return denied('Landing ticket expired');
	if (r.action.endsWith('-receipt')) return receipt(sql, r, now);
	return enqueue(sql, r, now, slot);
}
function enqueue(sql: SqlStorage, r: Landing, now: number, slot?: Slot) {
	if (!slot && r.action !== 'wait') return denied('Unknown landing ticket');
	const item = sql
		.exec(
			`SELECT 1 FROM items WHERE id=? AND NOT coalesce(json_extract(state,'$.deleted'),0)`,
			r.id!
		)
		.toArray();
	if (!item.length) return denied('Waiting for item on Tracker hub');
	sql.exec(
		`INSERT INTO landing_queue(ticket,node,repo,id,pr,touched,phase) VALUES(?,?,?,?,?,?,'waiting')
 ON CONFLICT(ticket) DO UPDATE SET touched=excluded.touched`,
		r.ticket,
		r.node,
		r.repo,
		r.id!,
		r.pr!,
		now
	);
	return grant(sql, r);
}

function ownedCheck(sql: SqlStorage, r: Landing) {
	const reservation = sql
		.exec<Slot>('SELECT * FROM landing_checks WHERE ticket=? AND id IS NOT NULL', r.ticket)
		.toArray()[0];
	return !reservation || owns(reservation, r);
}

export function landingDrained(sql: SqlStorage) {
	sql.exec(schema);
	return (
		sql
			.exec(
				`SELECT 1 FROM landing_queue WHERE phase='merging'
 OR (phase='waiting' AND touched>=?) LIMIT 1`,
				Date.now() - 120000
			)
			.toArray().length === 0
	);
}
