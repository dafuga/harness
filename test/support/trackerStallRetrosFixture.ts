import { DatabaseSync } from 'node:sqlite';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, onTestFinished, vi } from 'vitest';
import { TrackerNativeRuntimeService } from '../../src/services/projects-sessions/TrackerNativeRuntimeService';
import { TrackerPersistenceService } from '../../src/services/projects-sessions/TrackerPersistenceService';
import { trackerCosRound } from '../../src/services/projects-sessions/tracker-native-runtime-service/trackerCosRound';
import { readWatchdogAlerts } from '../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostWatchdogState';
import { trackerWatchdogPort } from '../../src/services/projects-sessions/tracker-native-runtime-service/trackerWatchdogPort';
import { sendWatchdogAlerts } from '../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostCos';
import { claudePaneFixture } from './claudePaneFixture';
import { measureWorkload } from './measureWorkload';
import { withTempDir } from './temporary';
import { alert, readCosPrompts } from './trackerCosDeliveryFixture';

export function stallRetroRuntime(db: DatabaseSync, now: () => number) {
	return new TrackerNativeRuntimeService(db, {
		node: 'daniel-primary-mbp',
		role: 'hub',
		now,
		planLaunch: (fields) => fields,
		validateModel: () => {},
		hostEffects: { watchdog: { chiefOfStaff: true, driver: '/usr/bin/false' } }
	});
}

export async function verifyNamedStallWait(
	mark: (verb: string, body?: object) => Promise<Response>,
	children: () => Promise<Response>
) {
	const reason = 'Waiting for Andriy to provide the fixture';
	expect((await mark('unblock')).status).toBe(409);
	expect(await (await mark('block', { reason })).json()).toMatchObject({
		status: 'blocked',
		needs_daniel: false
	});
	expect(await (await children()).json()).toEqual([]);
	return reason;
}

export function verifyStallRetros(
	runtime: TrackerNativeRuntimeService,
	id: string,
	advance: (elapsed: number) => void
) {
	return measureWorkload(
		'service.projects-sessions-tracker-native-runtime',
		'stall-retrospective',
		() =>
			withTempDir('hnt-stall-cos-', async (root) => {
				await verifyLocalStall(runtime, id, { advance, root });
				await verifyReplicatedStall(runtime, id);
			})
	);
}

async function verifyLocalStall(
	{ store, now, items }: TrackerNativeRuntimeService,
	id: string,
	{ advance, root }: { advance: (elapsed: number) => void; root: string }
) {
	const controller = new AbortController();
	onTestFinished(() => controller.abort());
	const pane = stallDeliveryPane(root, store, controller.signal);
	const round = trackerCosRound(store, pane.driver, {
		now,
		local: () => [...Object.values(readWatchdogAlerts(store)), ...pane.pending()]
	});
	await pane.prime();
	await round.run(controller.signal, false);
	const mark = (verb: string, reason?: string) =>
		items.handle(
			new Request(`http://tracker.fixture/items/${id}/${verb}`, {
				method: 'POST',
				headers: { 'x-tracker-as': 'Chief of Staff' },
				body: JSON.stringify({ reason })
			})
		);
	await mark('start');
	for (const reason of ['Waiting on Daniel to select the window', 'Awaiting release approval']) {
		await mark('block', reason);
		expect(await retroChildren(items, id)).toEqual([]);
		await mark('unblock');
	}
	const blocker = 'The deployed gate failed twice. Waiting for the replay window.';
	await mark('block', blocker);
	const retroId = await verifyRetroBrief(items, id);
	expect(Object.values(readWatchdogAlerts(store))).toContainEqual(
		expect.objectContaining({
			item_id: id,
			kind: 'session-stall',
			reason: expect.stringContaining('gate failed twice')
		})
	);
	await pane.received('The deployed gate failed twice.');
	pane.night();
	await round.run(controller.signal, true);
	await pane.received(pane.urgent.reason, pane.urgent.id);
	const group = { mark, advance, children: () => retroChildren(items, id) };
	await verifyGroupedStalls(group, retroId, blocker, pane.received);
	await round.run(controller.signal, false);
	controller.abort();
}

function stallDeliveryPane(root: string, store: TrackerPersistenceService, signal: AbortSignal) {
	const executable = join(root, 'tmux-fixture');
	writeFileSync(executable, `#!${process.execPath}\n${claudePaneFixture}`, { mode: 0o700 });
	const driver = trackerWatchdogPort(
		{ tmux: executable, chiefOfStaff: true },
		'daniel-primary-mbp'
	);
	const day = Date.UTC(2026, 10, 27, 21, 58);
	let clock = day;
	const started = performance.now();
	const date = vi.spyOn(Date, 'now').mockImplementation(() => clock + performance.now() - started);
	onTestFinished(() => date.mockRestore());
	const routine = alert('alert', day + 100);
	const decision = alert('chief-review', day + 200);
	const urgent = alert('urgent-launch-queue-stuck', day + 300);
	return {
		driver,
		urgent,
		pending: () => (clock === day ? [routine] : [routine, decision, urgent]),
		async prime() {
			await sendWatchdogAlerts(store, driver, [alert('alert', day)], signal);
			expect(readCosPrompts(root)).toHaveLength(1);
		},
		night() {
			clock += 5 * 60_000;
		},
		async received(reason: string, receipt?: string) {
			const wait = { timeout: 5_000 };
			await expect.poll(() => readCosPrompts(root).join(' '), wait).toContain(reason);
			const delivered = () => JSON.parse(store.getMeta('watchdog_cos_sent') ?? '[]');
			const id =
				receipt ??
				Object.values(readWatchdogAlerts(store)).find((row) => row.reason.includes(reason))?.id;
			expect(id).toBeDefined();
			await expect.poll(delivered, wait).toContain(id);
			expect(delivered()).not.toContain(routine.id);
			expect(readCosPrompts(root).join(' ')).not.toContain(decision.reason);
		}
	};
}

async function verifyGroupedStalls(
	{
		mark,
		advance,
		children
	}: {
		mark: (verb: string, reason?: string) => Promise<Response>;
		advance: (elapsed: number) => void;
		children: () => Promise<unknown>;
	},
	retroId: string,
	blocker: string,
	received: (reason: string) => Promise<void>
) {
	await mark('unblock');
	await mark('block', 'A new blocker: checkout verification failed.');
	expect(await children()).toMatchObject([
		{
			id: retroId,
			notes_log: expect.arrayContaining([
				expect.objectContaining({ text: expect.stringContaining('checkout verification failed') })
			])
		}
	]);
	await received('A new blocker: checkout verification failed.');
	advance(24 * 60 * 60_000 + 1);
	await mark('unblock');
	await mark('block', blocker);
	expect(await children()).toMatchObject([{ id: retroId }]);
}

async function verifyRetroBrief(items: TrackerNativeRuntimeService['items'], parent: string) {
	const [retro] = await retroChildren(items, parent);
	expect(retro).toMatchObject({
		title: 'Retro: Synthetic bridge review',
		parent,
		owner: 'Chief of Staff',
		model: 'gpt-6.2-sol:low',
		auto: expect.stringMatching(/^daniel-primary-mbp@/),
		notes: expect.stringMatching(/root cause[\s\S]+monitoring[\s\S]+relaunch/i)
	});
	return retro.id as string;
}

async function verifyReplicatedStall(
	{ store, now, items }: TrackerNativeRuntimeService,
	id: string
) {
	const peerDb = new DatabaseSync(':memory:');
	try {
		const peer = new TrackerPersistenceService(peerDb, 'harbor-mbp-2', { now });
		const report = peer.appendLocal({
			itemId: id,
			fields: { status: 'blocked', blocked_reason: 'The secondary checkout could not boot.' }
		});
		expect(store.applyOps([report])).toBe(1);
		expect(store.applyOps([report])).toBe(0);
		const children = await retroChildren(items, id);
		expect(children).toHaveLength(2);
		expect(children).toContainEqual(
			expect.objectContaining({
				notes: expect.stringContaining('harbor-mbp-2 (blocked)')
			})
		);
	} finally {
		peerDb.close();
	}
}

async function retroChildren(items: TrackerNativeRuntimeService['items'], id: string) {
	return (
		await items.handle(new Request(`http://tracker.fixture/items?status=all&parent=${id}`))
	).json();
}
