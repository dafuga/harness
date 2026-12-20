import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { Miniflare } from 'miniflare';
import { afterEach, beforeEach, expect, test } from 'vitest';
const source = `
import { DurableObject } from 'cloudflare:workers';
import { initializeTrackerHub } from './trackerHubSchema';
import { importRemoteRuns } from './trackerHubTelemetry';
import * as store from './agentControlStore';
export class Controls extends DurableObject {
	constructor(ctx, env) {
		super(ctx, env);
		initializeTrackerHub(ctx.storage, 'test', 1);
		store.ensureAgentControlSchema(ctx.storage.sql);
	}
	async fetch(request) {
		const [method, host, data] = await request.json();
		const { storage } = this.ctx;
		const { sql } = storage;
		const methods = {
			seed: () => { importRemoteRuns(storage, host, data, 2); return true; },
			reserve: () => store.reserveAgentControl(storage, data),
			poll: () => store.pollAgentControls(sql, host),
			result: () => store.submitAgentControlResult(storage, host, data),
			state: () => store.readAgentControlState(sql,host,data.run,data.project),
			read: () => store.readAgentControl(sql, data.actor, data.project, data.requestId)
		};
		return Response.json(methods[method]());
	}
}
export default {fetch(request, env) { return env.HUB.getByName('hub').fetch(request); }};
`;
let directory: string;
let worker: Miniflare;
async function start() {
	const bundle = await build({
		stdin: {
			contents: source,
			resolveDir: fileURLToPath(new URL('../src/lib/projects-sessions/store/', import.meta.url))
		},
		bundle: true,
		format: 'esm',
		platform: 'neutral',
		external: ['cloudflare:workers'],
		write: false
	});
	worker = new Miniflare({
		cf: false,
		host: '127.0.0.1',
		resourcePersistencePath: directory,
		workers: [
			{
				config: {
					name: 'controls',
					compatibilityDate: '2026-10-12',
					manifest: {
						mainModule: 'index.js',
						modules: { 'index.js': { type: 'esm', contents: bundle.outputFiles[0].text } }
					},
					env: { HUB: { type: 'durable-object', worker: 'controls', exportName: 'Controls' } },
					exports: { Controls: { type: 'durable-object', storage: 'sqlite' } }
				}
			}
		]
	});
	await worker.ready;
}
async function call(method: string, data: object | null = null, host = 'nuc') {
	const response = await fetch((await worker.ready).origin, {
		method: 'POST',
		body: JSON.stringify([method, host, method === 'result' ? { ...identity, ...data } : data])
	});
	expect(response.status).toBe(200);
	return response.json();
}
const run = {
	id: 686,
	revision: 3,
	item_id: '8gmb08',
	project: 'harness',
	attempt: 1,
	cli: 'codex',
	model: 'gpt-6.3-astra',
	state: 'running',
	started_at: 1770000000000,
	ended_at: null
};
const command = {
	actor: 'alice',
	project: 'harness',
	requestId: 'req',
	host: 'nuc',
	run: '686',
	action: 'pause',
	position: 3
};
const identity = { itemId: run.item_id, startedAt: run.started_at };
const pending = { ...command, status: 'pending' };
const applied = { ...command, status: 'applied' };
beforeEach(async () => {
	directory = await mkdtemp(join(tmpdir(), 'control-test-'));
	await start();
	await call('seed', [run]);
});
afterEach(async () => {
	await worker?.dispose();
	await rm(directory, { recursive: true, force: true });
});
test('identical concurrent requests and results survive Worker restarts', async () => {
	const reserve = () => call('reserve', command);
	expect(await Promise.all([reserve(), reserve()])).toEqual([pending, pending]);
	await worker.dispose();
	await start();
	expect(await call('poll')).toEqual([{ ...pending, ...identity }]);
	expect(await call('poll', null, 'mac')).toEqual([]);
	expect(await call('result', applied, 'mac')).toBeNull();
	expect(await call('result', { ...applied, position: 4 })).toBeNull();
	expect(await call('result', { ...applied, action: 'resume' })).toBeNull();
	expect(await call('result', applied)).toEqual(applied);
	await worker.dispose();
	await start();
	expect(await call('poll')).toEqual([]);
	expect(await reserve()).toEqual(applied);
	expect(await call('read', command)).toEqual(applied);
	expect(await call('result', applied)).toEqual(applied);
	expect(await call('result', { ...applied, status: 'failed' })).toBeNull();
});
test('actors race for one run and cannot reuse stale positions or read each other', async () => {
	const other = { ...command, actor: 'bob' };
	const results = await Promise.all([call('reserve', command), call('reserve', other)]);
	expect(results.filter(Boolean)).toHaveLength(1);
	const winner = results[0] ? command : other;
	const loser = results[0] ? other : command;
	expect(await call('read', loser)).toBeNull();
	expect(await call('read', { ...winner, project: 'elsewhere' })).toBeNull();
	expect(await call('reserve', { ...loser, position: 4 })).toBeNull();
	expect(await call('result', { ...loser, status: 'applied' })).toBeNull();
	expect(await call('result', { ...winner, status: 'applied' })).toEqual({
		...winner,
		status: 'applied'
	});
	for (const position of [2, 3]) expect(await call('reserve', { ...loser, position })).toBeNull();
	await call('seed', [{ ...run, revision: 4 }]);
	expect(await call('reserve', { ...loser, position: 4 })).toBeNull();
	const next = { ...loser, position: 4, action: 'resume', run: 686 };
	expect(await call('reserve', next)).toEqual({ ...next, status: 'pending' });
	const failed = { ...next, status: 'failed' };
	expect(await call('result', failed)).toEqual(failed);
	expect(await call('read', winner)).toEqual({ ...winner, status: 'applied' });
});
test('only current host and project runs are eligible, including numeric route parameters', async () => {
	for (const patch of [
		{ host: 'mac' },
		{ run: 'missing' },
		{ project: 'elsewhere' },
		{ action: 'kill' },
		{ position: -1 },
		{ position: 1.1 }
	])
		expect(await call('reserve', { ...command, ...patch })).toBeNull();
	await call('seed', [{ ...run, id: 12 }], 'mac');
	const mac = { ...command, host: 'mac', run: 12 };
	expect(await call('reserve', mac)).toEqual({ ...mac, status: 'pending' });
	for (const patch of [command, { ...mac, position: 4 }, { ...mac, action: 'resume' }])
		expect(await call('reserve', patch)).toBeNull();
	expect(await call('poll')).toEqual([]);
	await call('seed', [{ ...run, id: 12, state: 'finished', ended_at: 1770000000300 }], 'mac');
	expect(await call('poll', null, 'mac')).toEqual([]);
	expect(await call('result', { ...mac, status: 'applied' }, 'mac')).toBeNull();
	expect(await call('reserve', { ...mac, requestId: 'new' })).toBeNull();
});
test('a reused host ID cannot inherit an outstanding command', async () => {
	expect(await call('reserve', command)).toEqual(pending);
	await call('seed', [{ ...run, activity_at: run.started_at + 5 }]);
	expect(await call('poll')).toEqual([{ ...pending, ...identity }]);
	await call('seed', [{ ...run, item_id: 'different', started_at: run.started_at + 10 }]);
	expect(await call('poll')).toEqual([]);
	expect(await call('result', applied)).toBeNull();
});
test('only a current running revision can be paused, never resumed first', async () => {
	for (const patch of [{ position: 2 }, { position: 4 }, { action: 'resume' }])
		expect(await call('reserve', { ...command, ...patch })).toBeNull();
	const invalid = [
		{ ended_at: 1 },
		{ state: 'paused' },
		{ state: 'verifying' },
		{ item_id: null },
		{ started_at: 0 }
	];
	for (const patch of invalid) {
		await call('seed', [{ ...run, ...patch }]);
		expect(await call('reserve', command)).toBeNull();
	}
});
test('native sync without revision advances only after a terminal result', async () => {
	await call('seed', [{ ...run, revision: undefined }]);
	const initial = { ...command, position: 0 };
	const next = { ...command, requestId: 'next', action: 'resume', position: 1 };
	expect(await call('reserve', command)).toBeNull();
	expect(await call('reserve', initial)).toEqual({ ...initial, status: 'pending' });
	await call('seed', [{ ...run, revision: undefined, observed_at: run.started_at + 20 }]);
	expect(await call('state', command)).toEqual({ position: 0, paused: false, pending: true });
	expect(await call('reserve', next)).toBeNull();
	await call('result', { ...initial, status: 'applied' });
	await worker.dispose();
	await start();
	expect(await call('state', command)).toEqual({ position: 1, paused: true, pending: false });
	expect(await call('reserve', next)).toEqual({ ...next, status: 'pending' });
	await call('result', { ...next, status: 'failed' });
	expect(await call('state', command)).toEqual({ position: 2, paused: true, pending: false });
});
