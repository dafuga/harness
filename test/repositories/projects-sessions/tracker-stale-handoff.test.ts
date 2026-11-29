import { DatabaseSync } from 'node:sqlite';
import { expect, test } from 'vitest';
import { TrackerItemReadRepository } from '../../../src/repositories/projects-sessions/TrackerItemReadRepository';
import { formatTrackerHostBrief } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostBrief';
import { TrackerPersistenceService } from '../../../src/services/projects-sessions/TrackerPersistenceService';

const id = 'application01';
const staff = 'Chief of Staff';
const idGate = 'waiting on Daniel Persona ID step';
const tooling = 'waiting on Chief of Staff for a screenshot-only browser path';
const handoff = 'stopped: browser unavailable; resume from: Daniel fills the whole form';
const supersededMark = 'older than the latest answer; not a Daniel action until verified again';

function fixture(database: DatabaseSync) {
	let now = Date.UTC(2026, 10, 28, 12);
	const store = new TrackerPersistenceService(database, 'fixture-mac', {
		chiefReview: 'local',
		now: () => (now += 60_000)
	});
	const items = new TrackerItemReadRepository(database);
	const write = (actor: string, fields: Record<string, string | number | null>) =>
		store.appendLocal({ itemId: id, actor, fields });
	write(staff, { title: 'Fixture application', status: 'in_progress', owner: staff });
	write(staff, {
		needs_daniel: 1,
		resolved: 0,
		question: 'Can you complete the ID check?',
		options: JSON.stringify([
			{ label: 'Done', effect: 'Staff continues', recommended: true },
			{ label: 'Later', effect: 'The form waits' }
		])
	});
	write(staff, { status: 'blocked', blocked_reason: idGate, 'note+': handoff });
	const answer = (text: string) =>
		write(staff, { resolved: 1, answer: text, answered_at: new Date(now).toISOString() });
	const status = () => items.digest(now);
	const text = () => items.digestText(now);
	const brief = () => formatTrackerHostBrief(items.get(id), 'Done.', { recovery: true });
	return { write, answer, status, text, brief };
}

const underDaniel = (digest: ReturnType<TrackerItemReadRepository['digest']>) =>
	digest.to_unblock.map((item) => item.blocked_reason ?? item.question);

test('an answered ID prompt does not leave its old blocker under Daniel', () => {
	using database = new DatabaseSync(':memory:');
	const run = fixture(database);
	run.answer('The ID prompt is resolved. Staff fills the business fields.');
	expect(underDaniel(run.status())).toEqual([]);
	expect(run.text()).toContain(`blocked: ${idGate} (${supersededMark})`);
});

test('a handoff older than a newer instruction is marked superseded in the next brief', () => {
	using database = new DatabaseSync(':memory:');
	const run = fixture(database);
	expect(run.brief()).not.toContain('This handoff is older than');
	run.answer('Staff fills the business fields. Only the ID check is Daniel’s.');
	expect(run.brief()).toContain('This handoff is older than the latest answer');
	run.write(staff, { 'note+': 'stopped: tooling; resume from: staff enters the fields' });
	expect(run.brief()).not.toContain('This handoff is older than');
});

test('tooling blocks, policy stops and disappeared runs never become Daniel actions', () => {
	using database = new DatabaseSync(':memory:');
	const run = fixture(database);
	run.answer('Staff fills the business fields.');
	run.write('fixture-run', { status: 'blocked', blocked_reason: tooling });
	expect(underDaniel(run.status())).toEqual([]);
	expect(run.status().blocked[0]).toMatchObject({ owner: staff, blocked_reason: tooling });
	run.write('fixture-run', {
		status: 'blocked',
		blocked_reason: 'Policy stop: needs Daniel to change the confirmed scope'
	});
	expect(underDaniel(run.status())).toEqual([]);
	run.write('tracker', { 'note+': 'Run abandoned: Managed tmux session disappeared' });
	expect(underDaniel(run.status())).toEqual([]);
});

test('the ID check returns under Daniel once Chief of Staff verifies it as the gate now', () => {
	using database = new DatabaseSync(':memory:');
	const run = fixture(database);
	expect(underDaniel(run.status())).toEqual([idGate]);
	run.answer('Staff fills the business fields.');
	run.write(staff, { status: 'blocked', blocked_reason: `${idGate}, checked on the portal now` });
	expect(underDaniel(run.status())).toEqual([`${idGate}, checked on the portal now`]);
	expect(run.text()).not.toContain(supersededMark);
});
