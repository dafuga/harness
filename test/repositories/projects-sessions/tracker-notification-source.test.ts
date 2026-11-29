import { DatabaseSync } from 'node:sqlite';
import { expect, test } from 'vitest';
import type { TrackerLocalApiService } from '../../../src/services/projects-sessions/TrackerLocalApiService';
import { TrackerNativeRuntimeService } from '../../../src/services/projects-sessions/TrackerNativeRuntimeService';
import {
	notificationFixture,
	owner,
	start,
	wire,
	worker
} from '../../services/projects-sessions/tracker-notification/fixture';
import { trackerAgentRoute } from '../../../src/services/projects-sessions/tracker-node-service/trackerAgentRoute';
import { measureWorkload } from '../../support/measureWorkload';

test('delivers a committed item completion once through the shared Tracker journal source', async () => {
	const database = new DatabaseSync(':memory:');
	try {
		const reference = 'https://fixture.invalid/complete';
		const fixture = notificationFixture();
		const {
			items: api,
			notifications,
			store
		} = new TrackerNativeRuntimeService(database, {
			node: 'fixture-owner',
			role: 'spoke',
			now: () => start,
			timeZone: 'Europe/Lisbon',
			notification: {
				queue: fixture.queue,
				destinations: fixture.options.destinations,
				resolveDestination: (target) =>
					target && typeof target === 'object' && 'url' in target && target.url === reference
						? worker
						: undefined
			}
		});
		if (!notifications) throw new Error('Fixture notification service is required');
		const create = await post(api, '/items', { title: 'Fixture task', callback_url: reference });
		expect(create.status).toBe(201);
		const { id } = await create.json();
		await notifications.tick();
		expect(fixture.calls).toHaveLength(0);
		const complete = await post(api, `/items/${id}/done`, { note: 'Fixture completion note' });
		expect(complete.status).toBe(200);
		await Promise.all([notifications.tick(), notifications.tick()]);
		expect(fixture.calls).toHaveLength(1);
		expect(fixture.calls[0].destination).toEqual(worker);
		expect(wire(fixture.calls[0])).toMatchObject({
			events: ['done'],
			node: 'fixture-owner',
			item: { id, status: 'done', notes_log: [{ text: 'Fixture completion note' }] }
		});
		expect(JSON.stringify(fixture.calls[0])).not.toContain(reference);
		expect(store.maxSeq()).toBe(2);
	} finally {
		database.close();
	}
});

function post(api: TrackerLocalApiService, path: string, payload: object) {
	return api.handle(
		new Request(`http://fixture.invalid${path}`, { method: 'POST', body: JSON.stringify(payload) })
	);
}

test('manages local agent bindings and queues matching completions through the journal', async () => {
	await measureWorkload(
		'repository.projects-sessions-tracker-notification-source',
		'agent-registration-lifecycle',
		async () => {
			const database = new DatabaseSync(':memory:');
			try {
				await proveAgentBindings(database);
			} finally {
				database.close();
			}
		}
	);
});

async function proveAgentBindings(database: DatabaseSync) {
	const fixture = notificationFixture();
	const url = 'https://fixture.invalid/private-fixture-path';
	const runtime = new TrackerNativeRuntimeService(database, {
		node: 'fixture-bot-node',
		role: 'spoke',
		now: () => start,
		notification: {
			queue: fixture.queue,
			destinations: fixture.options.destinations,
			legacyDestinations: {
				urls: new Map([[url, worker.id]]),
				commands: new Map([['notify', owner.id]])
			}
		}
	});
	const list = () => agentRequest(runtime, 'GET', '/agents');
	const remove = () => agentRequest(runtime, 'DELETE', '/agents/Fixture%20Bot');
	const register = (target: object) =>
		agentRequest(runtime, 'POST', '/agents', { name: ' Fixture Bot ', ...target });
	expect(await (await list()).json()).toEqual([]);
	for (const target of [
		{ url: 'https://unlisted.invalid/wake' },
		{ cmd: 'unlisted' },
		{ url, cmd: 'notify' }
	])
		expect((await register(target)).status).toBe(400);
	expect((await register({ url })).status).toBe(201);
	expect(await (await list()).json()).toEqual([
		{ name: 'Fixture Bot', target: 'webhook fixture.invalid' }
	]);
	expect(await (await register({ cmd: 'notify' })).json()).toEqual({
		name: 'Fixture Bot',
		target: 'command'
	});
	expect(runtime.store.maxSeq()).toBe(0);
	await finishAgentItem(runtime, 'Fixture Bot', 'Registered completion');
	await finishAgentItem(runtime, 'Fixture Bot', 'Registered resolution', 'resolve');
	await finishAgentItem(runtime, 'fixture bot', 'Different agent casing');
	expect(fixture.calls.map(({ destination }) => destination)).toEqual([owner, owner]);
	expect(fixture.calls.map(wire)).toMatchObject([
		{ events: ['done'], item: { agent: 'Fixture Bot' } },
		{ events: ['resolved'], item: { agent: 'Fixture Bot' } }
	]);
	expect((await remove()).status).toBe(200);
	expect((await remove()).status).toBe(404);
	await finishAgentItem(runtime, 'Fixture Bot', 'Completion after removal');
	expect(fixture.calls).toHaveLength(2);
	expect(await (await list()).json()).toEqual([]);
	await verifyRetainedRegistration(database, runtime);
}

async function verifyRetainedRegistration(
	database: DatabaseSync,
	runtime: TrackerNativeRuntimeService
) {
	database
		.prepare('INSERT INTO agents (name, target, created_at) VALUES (?, ?, ?)')
		.run(
			'Retained',
			JSON.stringify({ url: 'https://retained.invalid/private-path?fixture=private-value' }),
			start
		);
	const list = await agentRequest(runtime, 'GET', '/agents');
	expect(await list.json()).toEqual([{ name: 'Retained', target: 'webhook retained.invalid' }]);
	expect(runtime.notificationSource.agent('Retained')).toBeUndefined();
	expect((await agentRequest(runtime, 'DELETE', '/agents/Retained')).status).toBe(200);
}

function agentRequest(
	runtime: TrackerNativeRuntimeService,
	method: string,
	path: string,
	body?: object
) {
	const request = new Request('http://fixture.invalid' + path, {
		method,
		body: body && JSON.stringify(body)
	});
	const response = trackerAgentRoute(request, path, runtime);
	if (!response) throw new Error('fixture agent route did not match');
	return Promise.resolve(response);
}

async function finishAgentItem(
	runtime: TrackerNativeRuntimeService,
	agent: string,
	title: string,
	action = 'done'
) {
	const item = await post(runtime.items, '/items', { title, agent });
	expect(item.status).toBe(201);
	const { id } = await item.json();
	expect((await post(runtime.items, `/items/${id}/${action}`, {})).status).toBe(200);
	await runtime.notifications!.tick();
}
