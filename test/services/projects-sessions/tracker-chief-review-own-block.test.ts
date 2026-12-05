import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { TrackerItemReadRepository } from '../../../src/repositories/projects-sessions/TrackerItemReadRepository';
import { TrackerLocalApiService } from '../../../src/services/projects-sessions/TrackerLocalApiService';
import { TrackerPersistenceService } from '../../../src/services/projects-sessions/TrackerPersistenceService';
import { trackerChiefReviewAlerts } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerChiefReviewQueue';

const now = () => Date.UTC(2026, 10, 21, 12);
const reason = 'Waiting on Daniel for the sample fixture decision';
const chief = 'Chief of Staff';
let database: DatabaseSync;
let store: TrackerPersistenceService;
let api: TrackerLocalApiService;
let id: string;
beforeEach(async () => {
	database = new DatabaseSync(':memory:');
	store = new TrackerPersistenceService(database, 'fixture-mac', { now, chiefReview: 'local' });
	api = new TrackerLocalApiService(store, new TrackerItemReadRepository(database), { now });
	id = (await send('/items', { title: 'Sample fixture handoff' })).id;
});
afterEach(() => database.close());

async function send(path: string, body?: object, actor?: string) {
	const response = await api.handle(
		new Request(`http://tracker.local${path}`, {
			method: body ? 'POST' : 'GET',
			headers: actor ? { 'x-tracker-as': actor } : {},
			body: body && JSON.stringify(body)
		})
	);
	expect(response.ok).toBe(true);
	return response.json();
}
const mark = (verb: string, body: object, actor?: string) =>
	send(`/items/${id}/${verb}`, body, actor);
const unblocks = async () => (await send('/digest')).to_unblock;

test.each(['answer', 'resolve'])(
	'a Chief of Staff %s of a held block keeps the block reason, off the list for Daniel',
	async (verb) => {
		await mark('block', { reason }, 'sample-worker');
		await mark(verb, { answer: 'Stays blocked' }, chief);
		expect(await send(`/items/${id}`)).toMatchObject({ status: 'blocked', blocked_reason: reason });
		expect(trackerChiefReviewAlerts(store)).toEqual([]);
		expect(await unblocks()).toEqual([]);
	}
);

test('an answer that finishes the item does not restore the block reason', async () => {
	await mark('block', { reason }, 'sample-worker');
	await mark('answer', { answer: 'No longer needed', done: true }, chief);
	expect(await send(`/items/${id}`)).toMatchObject({ status: 'done', blocked_reason: null });
});

test('a later Chief of Staff block on Daniel is listed for Daniel again', async () => {
	await mark('block', { reason }, 'sample-worker');
	await mark('answer', { answer: 'Stays blocked' }, chief);
	await mark('block', { reason: 'Waiting on Daniel for a second sample decision' }, chief);
	expect(await unblocks()).toMatchObject([{ id }]);
});

test.each([reason, 'FOR CoS: waiting on Daniel for the sample fixture'])(
	'a Chief of Staff block edit is never queued for review: %s',
	async (text) => {
		await mark('block', { reason: text }, chief);
		expect(await send(`/items/${id}`)).toMatchObject({ blocked_reason: text });
		expect(trackerChiefReviewAlerts(store)).toEqual([]);
	}
);

test('a Chief of Staff block edit keeps a session question that still waits', async () => {
	const options = [
		{ label: 'First sample', effect: 'Use it.', recommended: true },
		{ label: 'Second sample', effect: 'Use that.' }
	];
	await mark('flag', { question: 'Which sample?', options }, 'sample-worker');
	await mark('block', { reason }, chief);
	expect(trackerChiefReviewAlerts(store)).toMatchObject([{ item_id: id, kind: 'chief-review' }]);
	expect(await send(`/items/${id}`)).toMatchObject({ blocked_reason: reason });
});
