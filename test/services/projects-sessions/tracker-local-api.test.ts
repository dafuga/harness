import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { TrackerItemReadRepository } from '../../../src/repositories/projects-sessions/TrackerItemReadRepository';
import { TrackerRecurringRepository } from '../../../src/repositories/projects-sessions/TrackerRecurringRepository';
import { TrackerRunReadRepository } from '../../../src/repositories/projects-sessions/TrackerRunReadRepository';
import { TrackerLocalApiService } from '../../../src/services/projects-sessions/TrackerLocalApiService';
import { TrackerNativeRuntimeService } from '../../../src/services/projects-sessions/TrackerNativeRuntimeService';
import { TrackerPersistenceService } from '../../../src/services/projects-sessions/TrackerPersistenceService';
import { readWatchdogAlerts } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostWatchdogState';

let database: DatabaseSync;
let store: TrackerPersistenceService;
let api: TrackerLocalApiService;
let now: number;

beforeEach(() => {
	now = Date.UTC(2026, 10, 21, 12);
	database = new DatabaseSync(':memory:');
	store = new TrackerPersistenceService(database, 'fixture-mac', {
		now: () => now,
		chiefReview: 'local'
	});
	const recurring = new TrackerRecurringRepository(store);
	api = new TrackerLocalApiService(store, new TrackerItemReadRepository(database), {
		now: () => now,
		planLaunch: (fields) => fields,
		runs: new TrackerRunReadRepository(database, store.node),
		recurring: { role: 'hub', history: (id, limit) => recurring.history(id, limit) }
	});
});

afterEach(() => database.close());

function request(path: string, method = 'GET', payload?: object | string, actor = 'fixture-actor') {
	return api.handle(
		new Request(`http://127.0.0.1:7700${path}`, {
			method,
			headers: { 'x-tracker-as': actor },
			body: typeof payload === 'string' ? payload : JSON.stringify(payload)
		})
	);
}

test('commits item and notes under the actor, serves the overview feed and returns tombstones', async () => {
	const created = await request('/items', 'POST', {
		title: 'Fixture bridge rollout',
		due: 'today',
		auto: true
	});
	expect(created.status).toBe(201);
	const { id, auto } = await created.json();
	expect(id).toMatch(/^[0-9a-z]{10}$/);
	expect(auto).toMatch(/^fixture-mac@2026-11-21T12:00:00(?:\.000)?Z#[0-9a-z-]+$/);
	const prefix = id.slice(0, 6);
	const noted = await request(`/items/${prefix}/progress`, 'POST', { text: 'Synthetic note' });
	expect(noted.status).toBe(200);
	expect(await noted.json()).toMatchObject({
		title: 'Fixture bridge rollout',
		status: 'in_progress',
		notes_log: [{ node: 'fixture-mac', text: 'Synthetic note' }]
	});
	expect(store.opsSince(0, 10).map((op) => op.actor)).toEqual(['fixture-actor', 'fixture-actor']);
	const overview = await request('/items?status=all&limit=-1');
	expect(await overview.json()).toMatchObject([{ id, status: 'in_progress' }]);
	const priority = await request('/items/' + id + '/priority', 'POST', { priority: 'urgent' });
	expect(await priority.json()).toMatchObject({ priority: 'urgent' });
	expect(await (await request('/items')).json()).toMatchObject([{ priority: 'urgent' }]);
	const digest = await request('/digest?format=text');
	expect(digest.headers.get('content-type')).toBe('text/plain; charset=utf-8');
	expect(await digest.text()).toMatch(/Fixture bridge rollout.*priority urgent/);
	const firstChase = await request(`/items/${prefix}/chase`, 'POST', { note: 'Asked for status' });
	expect(firstChase.status).toBe(200);
	expect(await firstChase.json()).toMatchObject({
		id,
		chased_count: 1,
		chased_by: 'fixture-actor',
		chased_reason: 'Asked for status'
	});
	await request(`/items/${prefix}/chase`, 'POST');
	await request(`/items/${prefix}/done`, 'POST');
	expect(await (await request('/items?chased=1')).json()).toMatchObject([
		{ id, status: 'done', chased_count: 2, chased_at: '2026-11-21T12:00:00.000Z' }
	]);
	expect(await (await request('/digest?format=text')).text()).toContain('Chased (7d) (1)');
	const removed = await request(`/items/${prefix}`, 'DELETE');
	expect(removed.status).toBe(200);
	expect(await removed.json()).toMatchObject({ id, deleted: true });
	expect((await request(`/items/${prefix}`)).status).toBe(404);
});

test('rejects invalid inputs and journals shortened add and update titles', async () => {
	const { id } = await (
		await request('/items', 'POST', { title: 'Unique fixture handoff' })
	).json();
	const duplicate = await request('/items', 'POST', { title: 'Unique fixture handoff' });
	expect(duplicate.status).toBe(409);
	expect(await duplicate.json()).toMatchObject({ code: 'open_duplicate', matches: [{ id }] });
	const check = await request('/check?text=Unique+fixture+handoff');
	expect(await check.json()).toMatchObject({ ignored: [], open: [{ id }] });
	const malformed = await request(`/items/${id}`, 'PATCH', '{');
	expect(malformed.status).toBe(400);
	expect(await malformed.json()).toEqual({ error: 'invalid JSON body' });
	const title =
		'Replace the fixture panel (ticket 12345), then write a full report for the next shift';
	const added = await request('/items', 'POST', { title });
	expect(added.status).toBe(201);
	const item = await added.json();
	expect(item).toMatchObject({
		title: 'Replace the fixture panel',
		notes_log: [{ text: 'Original title: ' + title }]
	});
	const retried = await request('/items', 'POST', { title });
	expect(await retried.json()).toMatchObject({
		code: 'open_duplicate',
		matches: [{ id: item.id }]
	});
	const rename = 'Inspect every connection before restarting the synthetic ventilation controller';
	const renamed = await request(`/items/${item.id}`, 'PATCH', {
		title: rename,
		append_note: 'Keep the inspection sheet.'
	});
	expect(renamed.status).toBe(200);
	expect(await (await request(`/items/${item.id}`)).json()).toMatchObject({
		title: 'Inspect every connection before restarting the synthetic ventilation',
		notes_log: [
			{ text: 'Original title: ' + title },
			{ text: 'Original title: ' + rename + '\n\nKeep the inspection sheet.' }
		]
	});
	expect((await request(`/items/${id}/launch`, 'POST')).status).toBe(404);
	expect(store.maxSeq()).toBe(3);
});

test('blocks, unblocks and reopens an item with durable notes', async () => {
	const runtime = new TrackerNativeRuntimeService(database, {
		node: 'fixture-mac',
		role: 'hub',
		now: () => now,
		planLaunch: (fields) => fields,
		validateModel: () => {}
	});
	({ store, items: api } = runtime);
	const { id } = await (
		await request('/items', 'POST', { title: 'Synthetic bridge review' })
	).json();
	const mark = (verb: string, body?: object) =>
		request(`/items/${id}/${verb}`, 'POST', body, 'Chief of Staff');
	expect((await mark('unblock')).status).toBe(409);
	expect(
		await (await mark('block', { reason: 'Waiting for Andriy to provide the fixture' })).json()
	).toMatchObject({
		status: 'blocked',
		needs_daniel: false
	});
	expect(await retroChildren(id)).toEqual([]);
	await mark('flag', { question: 'Which fixture?' });
	expect(await (await mark('unblock', { note: 'Available' })).json()).toMatchObject({
		status: 'in_progress',
		needs_daniel: true,
		notes_log: [
			{ text: 'blocked: Waiting for Andriy to provide the fixture' },
			{ text: 'unblocked: Available' }
		]
	});
	expect((await mark('done')).status).toBe(409);
	expect(await (await mark('done', { force: true })).json()).toMatchObject({
		status: 'done',
		needs_daniel: true
	});
	expect(await (await mark('unflag')).json()).toMatchObject({ needs_daniel: false });
	expect(await (await mark('reopen')).json()).toMatchObject({ status: 'open' });
	await verifyStallRetros(id, mark);
	await verifyProjectFollowUp();
});

async function retroChildren(id: string) {
	return (await request(`/items?status=all&parent=${id}`)).json();
}

async function verifyStallRetros(
	id: string,
	mark: (verb: string, body?: object) => Promise<Response>
) {
	await mark('start');
	await mark('block', { reason: 'The deployed gate failed twice. Waiting for the replay window.' });
	const [retro] = await retroChildren(id);
	expect(retro).toMatchObject({
		title: 'Retro: Synthetic bridge review',
		parent: id,
		owner: 'Chief of Staff',
		model: 'gpt-6.2-sol:low',
		notes: expect.stringMatching(/root cause[\s\S]+monitoring[\s\S]+relaunch/i)
	});
	expect(Object.values(readWatchdogAlerts(store))).toContainEqual(
		expect.objectContaining({
			item_id: id,
			kind: 'session-stall',
			reason: expect.stringContaining('gate failed twice')
		})
	);
	await mark('unblock');
	await mark('block', { reason: 'A new blocker: checkout verification failed.' });
	expect(await retroChildren(id)).toMatchObject([
		{ id: retro.id, notes: expect.stringContaining('checkout verification failed') }
	]);
	now += 24 * 60 * 60_000 + 1;
	await mark('unblock');
	await mark('block', { reason: 'The deployed gate failed twice. Waiting for the replay window.' });
	expect(await retroChildren(id)).toMatchObject([{ id: retro.id }]);
}

const proposal = {
	title: 'Elan proposal ready for review',
	project: 'elan',
	next_step: 'Choose the pilot scope'
};

async function verifyProjectFollowUp() {
	const project = await request('/items', 'POST', proposal, 'Daniel');
	expect(project.status).toBe(201);
	const idea = await project.json();
	expect(idea).toMatchObject({ next_step: 'Choose the pilot scope', needs_daniel: true });
	const followUp = (verb: string, body?: object, actor?: string) =>
		request(`/items/${idea.id}/${verb}`, 'POST', body, actor);
	expect(
		await (await followUp('done', { next_step: 'Approve the pilot scope' }, 'Daniel')).json()
	).toMatchObject({ status: 'done', needs_daniel: true, next_step: 'Approve the pilot scope' });
	expect(await (await request('/check?text=Elan+proposal+ready+for+review')).json()).toMatchObject({
		open: [{ id: idea.id, status: 'done', needs_daniel: true }]
	});
	expect(
		await (await followUp('answer', { answer: 'Discussed without deciding' })).json()
	).toMatchObject({
		next_step: 'Approve the pilot scope',
		answer: 'Discussed without deciding',
		needs_daniel: true
	});
	expect((await followUp('unflag')).status).toBe(409);
	expect((await followUp('move-on')).status).toBe(403);
	expect((await followUp('park', { until: '2026-11-22' })).status).toBe(403);
	expect((await followUp('park', { until: '2026-11-20' }, 'Daniel')).status).toBe(400);
	expect(await (await followUp('park', { until: '2026-11-22' }, 'Daniel')).json()).toMatchObject({
		status: 'done',
		needs_daniel: true
	});
	expect(await (await request('/items?flagged=1')).json()).toEqual([]);
	expect(await (await request('/digest?format=text')).text()).toContain('Parked until');
	now += 24 * 60 * 60 * 1000;
	expect(await (await request('/items?flagged=1')).json()).toMatchObject([{ id: idea.id }]);
	expect(await (await request('/digest')).json()).toMatchObject({
		needs_daniel: [
			{
				id: idea.id,
				project: 'elan',
				next_step: 'Approve the pilot scope',
				waiting_minutes: 1440
			}
		]
	});
	expect(await (await request('/digest?format=text&brief=1')).text()).toContain(
		'Tracker digest (brief)'
	);
	expect('blocked' in (await (await request('/digest?brief=1')).json())).toBe(false);
	expect(await (await followUp('move-on', undefined, 'Daniel')).json()).toMatchObject({
		status: 'done',
		needs_daniel: false
	});
	expect(await (await request('/items?flagged=1')).json()).toEqual([]);
}
