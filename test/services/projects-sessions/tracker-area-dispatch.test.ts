import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, vi, onTestFinished } from 'vitest';
import { TrackerNativeRuntimeService } from '../../../src/services/projects-sessions/TrackerNativeRuntimeService';
import { TrackerSyncAuthService } from '../../../src/services/networking-security/TrackerSyncAuthService';
import { TrackerDispatchRepository } from '../../../src/repositories/projects-sessions/TrackerDispatchRepository';
import { persistDispatchRun } from '../../../src/repositories/projects-sessions/tracker-dispatch-repository/dispatchRunRows';
import { TrackerSpokeSyncService } from '../../../src/services/projects-sessions/TrackerSpokeSyncService';
import type { TrackerSpokeTransport } from '../../../src/services/projects-sessions/TrackerSpokeSyncService.types';
import type { TrackerDispatchRunner } from '../../../src/services/projects-sessions/TrackerDispatchSchedulerService.types';
import { fixturePolicy, primary, secondary } from '../../support/trackerDispatcherFixture';
import { fixtureSecret, wire } from '../../support/trackerDispatchQueueFixture';

function computer(
	node: string,
	root: string,
	transport?: TrackerSpokeTransport,
	now: () => number = Date.now
) {
	const database = new DatabaseSync(':memory:');
	onTestFinished(() => database.close());
	const start = vi.fn<TrackerDispatchRunner['start']>(async ({ run, key }) => ({
		type: 'session',
		session: {
			id: run.item_id,
			tmux: 'auto-first1-r' + run.id,
			key,
			state: 'live',
			startedAt: now()
		}
	}));
	const confirmNeverStarted = vi.fn(async () => false);
	const stop = vi.fn(async () => true);
	const runtime = new TrackerNativeRuntimeService(database, {
		node,
		role: transport ? 'spoke' : 'hub',
		now,
		manualLaunch: true,
		planLaunch: (fields, current) => ({
			...fields,
			...(current?.auto ? { auto: current.auto } : {}),
			launch_target: node
		}),
		hostEffects: {
			launch: {
				driver: '/unused-fixture',
				repositories: { Harness: { repo: root, platform: 'macos' } }
			}
		},
		dispatch: {
			policy: fixturePolicy(now),
			runner: { start, observe: async () => undefined, stop, confirmNeverStarted }
		},
		...(transport
			? { links: [{ secret: fixtureSecret, transport, pullWaitSeconds: 0 }] }
			: { syncResponder: { auth: new TrackerSyncAuthService(fixtureSecret) } })
	});
	return { runtime, start, stop, confirmNeverStarted };
}
test('two normal schedulers targeting the same checkout hold the sibling until the owner stops', async () => {
	const root = mkdtempSync(join(tmpdir(), 'harness-areas-'));
	onTestFinished(() => rmSync(root, { recursive: true, force: true }));
	let clock = Date.now();
	const a = computer(primary, root, undefined, () => clock);
	const transport = wire(a.runtime.sync!);
	const b = computer(secondary, root, transport, () => clock);
	const link = new TrackerSpokeSyncService({
		store: b.runtime.store,
		transport,
		secret: fixtureSecret,
		pullWaitSeconds: 0
	});
	for (const [id, node, area] of [
		['first11111', primary, 'src/launcher'],
		['second2222', secondary, 'src/launcher/start.ts']
	]) {
		a.runtime.store.appendLocal({
			itemId: id,
			fields: {
				title: id,
				notes: 'See implementation note',
				project: 'Harness',
				kind: 'task',
				status: 'open',
				auto: id,
				launch_source: 'manual',
				computer: node,
				'note+': 'auto-launch requested on ' + node
			}
		});
		a.runtime.store.appendLocal({ itemId: id, fields: { 'note+': 'Areas: ' + area } });
	}
	await link.pull();
	const signal = new AbortController().signal;
	await a.runtime.scheduler!.tick(signal);
	await b.runtime.scheduler!.tick(signal);
	expect(a.start).toHaveBeenCalledTimes(1);
	expect(a.start.mock.calls[0][2]).toContain('Overlapping siblings: none');
	expect(b.start).not.toHaveBeenCalled();
	// Short area waits (< 5 minutes) raise no watchdog alert.
	expect(b.runtime.store.getMeta('watchdog_alerts') ?? '').not.toContain('first11111');
	clock += 5 * 60_000;
	await b.runtime.scheduler!.tick(signal);
	expect(b.runtime.store.getMeta('watchdog_alerts')).toContain('first11111');
	await stopMissingOwner(a, signal);
	await link.pull();
	await b.runtime.scheduler!.tick(signal);
	expect(b.start).toHaveBeenCalledTimes(1);
	expect(b.start.mock.calls[0][2]).toContain('Previous sibling order: waiting for first11111');
	expect(b.start.mock.calls[0][2]).toContain('tracker land second2222');
	expect(b.runtime.store.getMeta('watchdog_alerts') ?? '').not.toContain('first11111');
});

test('duplicate offline adds converge on one CoS notice naming both live items', async () => {
	const a = computer(primary, tmpdir());
	const transport = wire(a.runtime.sync!);
	const b = computer(secondary, tmpdir(), transport);
	const add = async (runtime: TrackerNativeRuntimeService) => {
		const response = await runtime.items.handle(
			new Request('http://fixture/items', {
				method: 'POST',
				body: JSON.stringify({ title: 'Review identical offline goal', agent: 'test' })
			})
		);
		expect(response.ok).toBe(true);
		return (await response.json()).id as string;
	};
	const ids = await Promise.all([add(a.runtime), add(b.runtime)]);
	expect(ids[0]).not.toBe(ids[1]);
	const link = new TrackerSpokeSyncService({
		store: b.runtime.store,
		transport,
		secret: fixtureSecret,
		pullWaitSeconds: 0
	});
	await link.push();
	await link.push();
	const alerts = JSON.parse(a.runtime.store.getMeta('watchdog_alerts') ?? '{}');
	const matches = Object.values(alerts).filter(
		(a) => (a as { kind: string }).kind === 'cos-message'
	);
	expect(matches).toHaveLength(1);
	for (const id of ids) expect((matches[0] as { reason: string }).reason).toContain(id);
});

async function stopMissingOwner(a: ReturnType<typeof computer>, signal: AbortSignal) {
	const runId = a.start.mock.calls[0][0].run.id;
	a.runtime.store.writeMeta({
		['harness_tracker_session_item:' + runId + ':second2222']: 'second2222'
	});
	await expect(a.runtime.scheduler!.stop('first11111', signal)).rejects.toThrow(
		/linked to another/
	);
	a.confirmNeverStarted.mockResolvedValue(true);
	await a.runtime.scheduler!.stop('first11111', signal);
	expect(a.stop).not.toHaveBeenCalled();
}

test('launch --force replaces an existing ghost run token and linked stop settles verifying or blocked runs when absent', async () => {
	const root = mkdtempSync(join(tmpdir(), 'harness-areas-force-'));
	onTestFinished(() => rmSync(root, { recursive: true, force: true }));
	const a = computer(primary, root);
	const signal = new AbortController().signal;
	a.runtime.store.appendLocal({
		itemId: 'ghost11111',
		fields: {
			title: 'Ghost run item',
			project: 'Harness',
			kind: 'task',
			status: 'open',
			auto: 'ghost-token-1',
			launch_source: 'manual',
			computer: primary
		}
	});
	a.runtime.store.appendLocal({
		itemId: 'other22222',
		fields: { title: 'Linked sibling', kind: 'task', status: 'in_progress' }
	});
	await a.runtime.scheduler!.tick(signal);
	expect(a.start).toHaveBeenCalledTimes(1);
	const forced = await a.runtime.items.handle(
		new Request('http://fixture/items/ghost11111/launch', {
			method: 'POST',
			body: JSON.stringify({ force: true })
		})
	);
	expect(forced.status).toBe(200);
	const forcedItem = await forced.json();
	expect(forcedItem.auto).toMatch(/#force-/);
	expect(forcedItem.auto).not.toBe('ghost-token-1');
	a.confirmNeverStarted.mockResolvedValueOnce(true);
	await a.runtime.scheduler!.tick(signal);
	expect(a.start).toHaveBeenCalledTimes(2);

	const dispatchRepo = new TrackerDispatchRepository(a.runtime.store);
	const runs = dispatchRepo.readSnapshot('ghost11111').runs;
	expect(runs[0]).toMatchObject({ state: 'finished', outcome: 'abandoned' });
	const run = runs[1];
	a.runtime.store.writeMeta({
		['harness_tracker_session_item:' + run.id + ':other22222']: 'other22222'
	});
	persistDispatchRun(
		a.runtime.store,
		{ ...run, state: 'verifying', revision: run.revision + 1 },
		primary
	);
	a.confirmNeverStarted.mockResolvedValue(true);
	await a.runtime.scheduler!.stop('ghost11111', signal);
	expect(dispatchRepo.readSnapshot('ghost11111').runs[1]).toMatchObject({
		state: 'finished',
		outcome: 'abandoned'
	});
});
