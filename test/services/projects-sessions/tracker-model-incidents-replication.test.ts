import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { TrackerItemReadRepository } from '../../../src/repositories/projects-sessions/TrackerItemReadRepository';
import { TrackerRunReadRepository } from '../../../src/repositories/projects-sessions/TrackerRunReadRepository';
import { TrackerLocalApiService } from '../../../src/services/projects-sessions/TrackerLocalApiService';
import { TrackerPersistenceService } from '../../../src/services/projects-sessions/TrackerPersistenceService';
import { trackerRunCost } from '../../../src/services/agents-providers/module-task-analytics-service/trackerRunRecords';
import { trackerHostModelPolicy } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostModelPick';
import { retryTrackerModel } from '../../../src/utils/agents-providers/retryTrackerModel';
import { trackerRunReport } from '../../../src/utils/agents-providers/trackerRunReport';

const afterCodexReset = Date.parse('2026-11-27T12:00:00Z');
const openDatabases: DatabaseSync[] = [];
const hostConfig = { maxRetries: 2, repositories: {}, driver: 'fixture' };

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
	const api = new TrackerLocalApiService(store, items, { now: () => now, runs });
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

test('replicates incidents across all 3 computers, enforces at pick/retry/launch, and rejects secrets', async () => {
	const primary = createReplica('daniel-primary-mbp');
	const mb2 = createReplica('harbor-mbp-2');
	const nuc = createReplica('dcnuc3');
	const { id } = await (
		await primary.request('/items', 'POST', { title: 'Write README guide' })
	).json();
	primary.database
		.prepare(
			`INSERT INTO runs VALUES (12, ?, 100, 'finished', 'codex', 'gpt-6.2-sol', 'sol', 'high', 'docs', 'done', 200, 0)`
		)
		.run(id);
	const seqBefore = primary.store.maxSeq();
	const secretResp = await primary.request('/models/incident', 'POST', {
		target: id.slice(0, 6),
		summary: 'Leaked token ghp_1234567890abcdefghij1234567890 during run'
	});
	expect(secretResp.status).toBe(400);
	expect(primary.store.maxSeq()).toBe(seqBefore);
	const recorded = await primary.request(
		'/models/incident',
		'POST',
		{ target: id.slice(0, 6), summary: 'Fabricated output' },
		'Chief of Staff'
	);
	expect(recorded.status).toBe(201);
	const ops = primary.store.opsSince(0, 100);
	mb2.store.applyOps(ops);
	nuc.store.applyOps(ops);
	await expectReplicaEnforcement([mb2, nuc], id);
});

async function expectReplicaEnforcement(
	replicas: ReturnType<typeof createReplica>[],
	itemId: string
) {
	const docsItem = {
		id: itemId,
		title: 'Write docs for sync',
		kind: 'task' as const,
		status: 'open' as const
	};
	for (const replica of replicas) {
		const report = await (await replica.request('/models/report')).json();
		expect(report.incidents[0].reported_by).toBe('Chief of Staff');
		const policy = trackerHostModelPolicy(replica.store, hostConfig, {
			now: () => afterCodexReset
		});
		expect(policy.pickModel(docsItem)).toMatchObject({ rung: { id: 'sol', effort: 'xhigh' } });
		expect(
			policy.redirectPick(docsItem, { cli: 'codex', model: 'gpt-6.2-sol', effort: 'high' })
		).toMatchObject({ rung: { id: 'sol', effort: 'xhigh' } });
		expect(
			retryTrackerModel(
				docsItem,
				{ rung: 'sol', model: 'gpt-6.2-sol', effort: 'medium' },
				{ now: afterCodexReset, qualityIncidents: replica.runs.incidents() }
			)
		).toMatchObject({ id: 'sol', effort: 'xhigh' });
	}
}

test('exhausted rungs leave unrelated work launchable and zero-run incidents appear in report', () => {
	const primary = createReplica('daniel-primary-mbp');
	const itemId = 'abc1234567';
	primary.store.appendLocal({ itemId, fields: { title: 'Write docs guide' } });
	seedExhaustedDocsIncidents(primary, itemId);
	const policy = trackerHostModelPolicy(primary.store, hostConfig, { now: () => afterCodexReset });
	const docsItem = {
		id: itemId,
		title: 'Write docs guide',
		kind: 'task' as const,
		status: 'open' as const
	};
	expect(policy.pickModel(docsItem)).toEqual({
		error: 'Tracker model cannot be selected for this task'
	});
	expect(
		policy.retryModel(docsItem, {
			id: 1,
			node: 'daniel-primary-mbp',
			rung: 'sol',
			model: 'gpt-6.2-sol',
			effort: 'high',
			kind: 'docs',
			cli: 'codex',
			pinned: false
		})
	).toBeNull();
	primary.store.appendLocal({ itemId: 'xyz9876543', fields: { title: 'Fix API parser bug' } });
	expect(
		policy.pickModel({
			id: 'xyz9876543',
			title: 'Fix API parser bug',
			kind: 'task',
			status: 'open'
		})
	).toMatchObject({ rung: { id: 'sol', effort: 'medium' } });
	expect(trackerRunReport([], trackerRunCost, primary.runs.incidents())).toEqual(
		expect.arrayContaining([
			expect.objectContaining({ rung: 'sol', kind: 'docs', runs: 0, incidents: 3 }),
			expect.objectContaining({ rung: 'opus', kind: 'docs', runs: 0, incidents: 1 })
		])
	);
});

function seedExhaustedDocsIncidents(primary: ReturnType<typeof createReplica>, itemId: string) {
	const rungs = [
		['sol', 'gpt-6.2-sol', 'medium'],
		['sol', 'gpt-6.2-sol', 'high'],
		['sol', 'gpt-6.2-sol', 'xhigh'],
		['opus', 'claude-opus-5-5', 'high']
	] as const;
	for (const [rung, model, effort] of rungs) {
		primary.store.appendLocal({
			itemId,
			fields: {
				'model_incident+': {
					run_id: null,
					computer: 'daniel-primary-mbp',
					rung,
					model,
					effort,
					kind: 'docs',
					task_type: 'default',
					summary: `Failed docs quality check on ${rung}:${effort}`,
					reported_by: 'Daniel',
					reported_at: new Date(afterCodexReset).toISOString()
				}
			}
		});
	}
}
