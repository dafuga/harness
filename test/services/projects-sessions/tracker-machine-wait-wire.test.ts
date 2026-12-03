import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import { expect, test, vi } from 'vitest';
import { TrackerNativeRuntimeService } from '../../../src/services/projects-sessions/TrackerNativeRuntimeService';
import { TrackerSyncAuthService } from '../../../src/services/networking-security/TrackerSyncAuthService';
import { TrackerSpokeSyncService } from '../../../src/services/projects-sessions/TrackerSpokeSyncService';
import { TrackerSupervisorService } from '../../../src/services/projects-sessions/TrackerSupervisorService';
import { trackerFleetMachineStore } from '../../../src/services/projects-sessions/tracker-native-runtime-service/nativeTrackerLinks';
import { trackerMachineWaitTick } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerMachineWaits';
import * as queueEvidence from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerCheckWaitEvidence';
import { fixturePolicy, primary, secondary } from '../../support/trackerDispatcherFixture';
import { fixtureSecret, wire } from '../../support/trackerDispatchQueueFixture';
import {
	fixtureActions,
	fixtureSample,
	itemId,
	writeReceipt
} from '../../support/trackerMachineWaitFixture';
import { withTempDir } from '../../support/temporary';

test('a passing MB2 queue receipt wakes the hub over the signed machine link', () =>
	withTempDir('tracker-capacity-wire-', async (root) => {
		const hubDb = new DatabaseSync(':memory:');
		const spokeDb = new DatabaseSync(':memory:');
		const queuePath = join(root, 'queue.sqlite');
		const queue = new DatabaseSync(queuePath);
		const readProofs = queueEvidence.localCheckWaitProofs;
		const read = vi
			.spyOn(queueEvidence, 'localCheckWaitProofs')
			.mockImplementation((waits, host, path) =>
				readProofs(waits, host, host === secondary ? queuePath : path)
			);
		try {
			queue.exec('CREATE TABLE requests(id TEXT PRIMARY KEY, request TEXT, result TEXT)');
			await proveWire(hubDb, spokeDb, queue, root);
		} finally {
			read.mockRestore();
			queue.close();
			spokeDb.close();
			hubDb.close();
		}
	}));

async function proveWire(
	hubDb: DatabaseSync,
	spokeDb: DatabaseSync,
	queue: DatabaseSync,
	root: string
) {
	const signal = new AbortController().signal;
	const now = Date.now;
	const runner = { start: vi.fn(async () => undefined), observe: async () => undefined };
	const hub = new TrackerNativeRuntimeService(hubDb, {
		node: primary,
		role: 'hub',
		now,
		dispatch: { policy: fixturePolicy(now), runner },
		syncResponder: {
			auth: new TrackerSyncAuthService(fixtureSecret),
			machines: trackerFleetMachineStore()
		}
	});
	const link = { secret: fixtureSecret, transport: wire(hub.sync!), pullWaitSeconds: 0 };
	const spoke = new TrackerNativeRuntimeService(spokeDb, {
		node: secondary,
		role: 'spoke',
		now,
		links: [link],
		dispatch: {
			policy: fixturePolicy(now),
			runner,
			telemetry: { sample: () => fixtureSample(1, now()) }
		}
	});
	hub.store.appendLocal({
		itemId,
		fields: {
			title: 'Verify PR 442 on MB2',
			owner: 'Harness Coder',
			project: 'Harness',
			status: 'in_progress'
		}
	});
	await fixtureActions(hub).block(secondary);
	await new TrackerSpokeSyncService({ ...link, store: spoke.store }).pull();
	await proveReceiptTransition({
		queue,
		hub,
		tick: trackerMachineWaitTick(hub, join(root, 'empty-hub.sqlite'))!,
		send: () => spoke.telemetry!(signal)
	});
	expect(runner.start).not.toHaveBeenCalled();
}

async function proveReceiptTransition({
	queue,
	hub,
	tick,
	send
}: {
	queue: DatabaseSync;
	hub: TrackerNativeRuntimeService;
	tick: (signal: AbortSignal) => Promise<void>;
	send: () => Promise<void>;
}) {
	const signal = new AbortController().signal;
	const query = hub.store.database.prepare(
		'SELECT status, auto, launch_target FROM items WHERE id = ?'
	);
	const item = () => query.get(itemId);
	await send();
	await tick(signal);
	expect(item()).toMatchObject({ status: 'blocked', auto: null });

	writeReceipt(queue, {}, { exact: false });
	await send();
	await tick(signal);
	expect(item()).toMatchObject({ status: 'blocked', auto: null });

	const supervisor = new TrackerSupervisorService(hub, {
		intervalMs: 60_000,
		ticks: { dispatch: async () => {} }
	});
	const controller = new AbortController();
	const running = supervisor.run(controller.signal);
	try {
		writeReceipt(queue);
		await send();
		await vi.waitFor(() =>
			expect(item()).toMatchObject({ status: 'open', launch_target: primary })
		);
	} finally {
		controller.abort();
		await running;
	}
}
