import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { TrackerItemReadRepository } from '../../../src/repositories/projects-sessions/TrackerItemReadRepository';
import { TrackerLocalApiService } from '../../../src/services/projects-sessions/TrackerLocalApiService';
import { TrackerPersistenceService } from '../../../src/services/projects-sessions/TrackerPersistenceService';
import { trackerChiefReviewAlerts } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerChiefReviewQueue';

const now = () => Date.UTC(2026, 10, 21, 12);
const reason = 'Waiting on Daniel for the sample fixture decision';
const chief = 'Chief of Staff';
const options = [
	{ label: 'First sample', effect: 'Use it.', recommended: true },
	{ label: 'Second sample', effect: 'Use that.' }
];
let database: DatabaseSync;
let store: TrackerPersistenceService;
let api: TrackerLocalApiService;
let id: string;
beforeEach(async () => {
	database = new DatabaseSync(':memory:');
	store = new TrackerPersistenceService(database, 'fixture-mac', { now, chiefReview: 'local' });
	api = new TrackerLocalApiService(store, new TrackerItemReadRepository(database), { now });
	id = (await (await send('/items', { title: 'Sample fixture handoff' })).json()).id;
});
afterEach(() => database.close());

function send(path: string, body?: object, actor?: string) {
	return api.handle(
		new Request(`http://tracker.local${path}`, {
			method: body ? 'POST' : 'GET',
			headers: actor ? { 'x-tracker-as': actor } : {},
			body: body && JSON.stringify(body)
		})
	);
}
const mark = (verb: string, body: object, actor?: string) =>
	send(`/items/${id}/${verb}`, body, actor);
const read = async (path: string, actor?: string) => (await send(path, undefined, actor)).json();
const item = () => read(`/items/${id}`);

test('Chief of Staff accepts a held block in one step', async () => {
	await mark('block', { reason }, 'sample-worker');
	expect((await mark('accept', {}, chief)).status).toBe(200);
	const accepted = await item();
	expect(accepted).toMatchObject({ status: 'blocked', blocked_reason: reason });
	expect(accepted.review_status).toBeUndefined();
	expect(trackerChiefReviewAlerts(store)).toEqual([]);
	expect((await read('/digest')).to_unblock).toEqual([]);
	expect(await read(`/review/${id}`)).toMatchObject({ answer: 'Block accepted.' });
});

test('a Chief of Staff block on a held session block clears the review', async () => {
	await mark('block', { reason }, 'sample-worker');
	await mark('block', { reason: 'Waiting on the sample build item' }, chief);
	expect((await item()).review_status).toBeUndefined();
	expect(trackerChiefReviewAlerts(store)).toEqual([]);
});

test.each(['sample-worker', 'daniel'])('%s cannot accept a held block', async (actor) => {
	await mark('block', { reason }, 'sample-worker');
	expect((await mark('accept', {}, actor)).status).toBe(403);
	expect(trackerChiefReviewAlerts(store)).toHaveLength(1);
});

test('a waiting question cannot be accepted, and keeps waiting', async () => {
	await mark('flag', { question: 'Which sample?', options }, 'sample-worker');
	await mark('block', { reason }, 'sample-worker');
	const refused = await mark('accept', {}, chief);
	expect(refused.status).toBe(409);
	expect(await refused.json()).toMatchObject({ error: expect.stringMatching(/only a block/) });
	expect(trackerChiefReviewAlerts(store)).toHaveLength(1);
});

test('there is nothing to accept when no block waits for review', async () => {
	await mark('block', { reason: 'Waiting on the sample build item' }, 'sample-worker');
	expect((await mark('accept', {}, chief)).status).toBe(409);
});

test('the review alert names the one-step accept for a block, not for a question', async () => {
	await mark('block', { reason }, 'sample-worker');
	const accept = `tracker review ${id} --accept --by "Chief of Staff"`;
	expect(trackerChiefReviewAlerts(store)[0].reason).toContain(accept);
	await mark('flag', { question: 'Which sample?', options }, 'sample-worker');
	expect(trackerChiefReviewAlerts(store)[0].reason).not.toContain('--accept');
});
