import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { formatNativeTrackerModels } from '../../../src/commands/projects-sessions/tracker-command/formatNativeTrackerModels';
import { nativeTrackerArgs } from '../../../src/commands/projects-sessions/tracker-command/nativeTrackerRequest';
import { TrackerItemReadRepository } from '../../../src/repositories/projects-sessions/TrackerItemReadRepository';
import { TrackerRunReadRepository } from '../../../src/repositories/projects-sessions/TrackerRunReadRepository';
import { TrackerLocalApiService } from '../../../src/services/projects-sessions/TrackerLocalApiService';
import { TrackerPersistenceService } from '../../../src/services/projects-sessions/TrackerPersistenceService';

const afterCodexReset = Date.parse('2026-11-27T12:00:00Z');
const openDatabases: DatabaseSync[] = [];

function createReplica(node: string, now = afterCodexReset) {
	const database = new DatabaseSync(':memory:');
	openDatabases.push(database);
	const store = new TrackerPersistenceService(database, node, { now: () => now });
	database.exec(`
		CREATE TABLE runs(id INTEGER, item_id TEXT, queued_at INTEGER, state TEXT, cli TEXT, model TEXT,
			rung TEXT, effort TEXT, kind TEXT, outcome TEXT, ended_at INTEGER, pinned INTEGER);
		CREATE TABLE remote_runs(node TEXT, id INTEGER, item_id TEXT, queued_at INTEGER, state TEXT, cli TEXT,
			model TEXT, rung TEXT, effort TEXT, kind TEXT, outcome TEXT, ended_at INTEGER, pinned INTEGER);
	`);
	const items = new TrackerItemReadRepository(database, () => now);
	const runs = new TrackerRunReadRepository(database, node);
	const api = new TrackerLocalApiService(store, items, {
		now: () => now,
		planLaunch: (fields) => fields,
		validateModel: () => {},
		runs
	});
	const request = (path: string, method = 'GET', payload?: object, actor = 'Chief of Staff') =>
		api.handle(
			new Request(`http://127.0.0.1:7700${path}`, {
				method,
				headers: { 'x-tracker-as': actor },
				body: payload ? JSON.stringify(payload) : undefined
			})
		);
	return { database, store, items, runs, api, request };
}

beforeEach(() => {
	vi.useFakeTimers({ toFake: ['Date'] });
	vi.setSystemTime(afterCodexReset);
});

afterEach(() => {
	vi.useRealTimers();
	while (openDatabases.length) openDatabases.pop()?.close();
});

test('parses tracker models incident CLI arguments', () => {
	const parsed = nativeTrackerArgs([
		'models',
		'incident',
		'daniel-primary-mbp#58',
		'Six phone approval requests expired',
		'--by',
		'Daniel'
	]);
	expect(parsed.request).toEqual({
		method: 'POST',
		path: '/models/incident',
		body: {
			target: 'daniel-primary-mbp#58',
			summary: 'Six phone approval requests expired',
			by: 'Daniel'
		}
	});
});

test('records run #58 incident, shows it in report, skips sol:high on docs, and respects Daniel override', async () => {
	const primary = createReplica('daniel-primary-mbp');
	const { id } = await (
		await primary.request('/items', 'POST', { title: 'Document live phone test' })
	).json();
	primary.database
		.prepare(
			`INSERT INTO runs VALUES (58, ?, 100, 'finished', 'codex', 'gpt-6.2-sol', 'sol', 'high', 'docs', 'done', 400, 0)`
		)
		.run(id);
	const created = await primary.request(
		'/models/incident',
		'POST',
		{
			target: 'daniel-primary-mbp#58',
			summary: 'Six phone approval requests expired.',
			by: 'Daniel'
		},
		'Daniel'
	);
	expect(created.status).toBe(201);
	const incident = await created.json();
	expect(incident).toMatchObject({
		item_id: id,
		run_id: 58,
		model: 'gpt-6.2-sol',
		effort: 'high',
		kind: 'docs',
		reported_by: 'Daniel'
	});
	expect(formatNativeTrackerModels(incident)).toContain(
		'recorded incident: sol (gpt-6.2-sol:high) on docs'
	);
	const report = await (await primary.request('/models/report')).json();
	expect(report.rows).toEqual(
		expect.arrayContaining([
			expect.objectContaining({ rung: 'sol', kind: 'docs', runs: 1, done: 1, incidents: 1 }),
			expect.objectContaining({ rung: 'sol', kind: '*', runs: 1, done: 1, incidents: 1 })
		])
	);
	expect(formatNativeTrackerModels(report)).toContain('success  incid');
	await expectDocsSkipAndOverride(primary);
});

async function expectDocsSkipAndOverride(primary: ReturnType<typeof createReplica>) {
	const { id: docsId } = await (
		await primary.request('/items', 'POST', { title: 'Write docs for phone flow' })
	).json();
	const docsPick = await (await primary.request(`/items/${docsId}/pick`)).json();
	expect(docsPick).toMatchObject({
		rung: 'sol',
		model: 'gpt-6.2-sol',
		effort: 'xhigh',
		kind: 'docs'
	});
	expect(docsPick.reason).toContain('sol:high after quality incident on docs');
	const { id: featureId } = await (
		await primary.request('/items', 'POST', { title: 'Implement retry backoff' })
	).json();
	expect(await (await primary.request(`/items/${featureId}/pick`)).json()).toMatchObject({
		rung: 'sol',
		effort: 'medium',
		kind: 'feature'
	});
	const pinned = await primary.request('/items', 'POST', {
		title: 'Write migration guide',
		model: 'sol:high',
		force: true
	});
	expect(pinned.status).toBe(201);
	const { id: pinnedId } = await pinned.json();
	expect(await (await primary.request(`/items/${pinnedId}/pick`)).json()).toMatchObject({
		rung: 'sol',
		effort: 'high',
		pinned: true
	});
}
