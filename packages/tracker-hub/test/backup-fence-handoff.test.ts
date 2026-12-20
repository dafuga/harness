import { expect, test, vi } from 'vitest';
import {
	backupJobName,
	createMockBackupBucket,
	InMemoryJobFence,
	routeAdminBackup,
	TrackerBackupJobRunner
} from '../src/lib/projects-sessions/backup';
import { createDisposableHubStorage, seedSyntheticHubState } from './support/backupFixture';

const baseMs = Date.parse('2026-12-17T03:35:00.000Z');

test('races Mac and Worker with B1 fence: one effect, stale rejection, restart replay', async () => {
	const clock = baseMs;
	const hub = createDisposableHubStorage({
		node: 'test-cf-hub',
		dbId: 'synth-db-fence',
		now: () => clock
	});
	const r2 = createMockBackupBucket({ mock: true, bucketName: 'tracker-test-r2' });
	try {
		seedSyntheticHubState(hub, clock);
		const fence = new InMemoryJobFence({
			now: () => clock,
			initialOwners: { [backupJobName]: 'worker', 'model-status': 'mac' },
			hubCursor: () => ({ db_id: hub.store.dbId, maxSeq: hub.store.maxSeq() })
		});
		const base = {
			storage: hub.storage,
			bucket: r2.bucket,
			fence,
			hub: 'test-cf-hub',
			prefix: 'fenced',
			now: () => clock
		};
		const workerRunner = new TrackerBackupJobRunner({ ...base, holder: 'worker:cf-1' });
		const macRunner = new TrackerBackupJobRunner({ ...base, holder: 'mac:primary-1' });

		const [workerOutcome, macOutcome] = await Promise.all([
			workerRunner.runCadence('hourly'),
			macRunner.runCadence('hourly')
		]);
		expect(workerOutcome.status).toBe('completed');
		expect(macOutcome.status).toBe('skipped');
		expect(r2.keys().filter((k) => k.includes('/snapshots/hourly/'))).toHaveLength(1);

		const stale = await fence.fence({
			job: backupJobName,
			action: 'acquire',
			holder: 'worker:cf-2',
			generation: 0,
			operation: 'stale-op',
			db_id: hub.store.dbId,
			cursor: hub.store.maxSeq() - 1
		});
		expect(stale.allowed).toBe(false);

		const putsBefore = r2.calls.filter((c) => c.op === 'put').length;
		const restarted = new TrackerBackupJobRunner({ ...base, holder: 'worker:cf-restarted' });
		expect((await restarted.runCadence('hourly')).status).toBe('replayed');
		expect(r2.calls.filter((c) => c.op === 'put').length).toBe(putsBefore);
	} finally {
		hub.close();
	}
});

async function handoffMacBackupToWorker(
	fence: InMemoryJobFence,
	db_id: string,
	cursor: number
): Promise<void> {
	const macLease = await fence.fence({
		job: backupJobName,
		action: 'acquire',
		holder: 'mac:primary-1',
		generation: 0,
		operation: 'mac-acq-1',
		db_id,
		cursor
	});
	expect(macLease.allowed).toBe(true);
	expect(
		(await fence.setOwner({ job: backupJobName, owner: 'worker', generation: macLease.generation }))
			.allowed
	).toBe(false);
	await fence.fence({
		job: backupJobName,
		action: 'release',
		holder: 'mac:primary-1',
		generation: macLease.generation,
		operation: 'mac-rel-1'
	});
	const off = await fence.setOwner({
		job: backupJobName,
		owner: 'off',
		generation: macLease.generation
	});
	const toWorker = await fence.setOwner({
		job: backupJobName,
		owner: 'worker',
		generation: off.generation
	});
	expect(toWorker.allowed).toBe(true);
}

test('fenced handoff Mac -> Worker -> Mac without overlap while unrelated Mac jobs continue', async () => {
	let clock = baseMs;
	const hub = createDisposableHubStorage({
		node: 'test-cf-hub',
		dbId: 'synth-db-handoff',
		now: () => clock
	});
	const r2 = createMockBackupBucket({ mock: true, bucketName: 'tracker-test-r2' });
	try {
		seedSyntheticHubState(hub, clock);
		const fence = new InMemoryJobFence({
			now: () => clock,
			initialOwners: { [backupJobName]: 'mac', 'model-status': 'mac' },
			hubCursor: () => ({ db_id: hub.store.dbId, maxSeq: hub.store.maxSeq() })
		});
		const workerRunner = new TrackerBackupJobRunner({
			storage: hub.storage,
			bucket: r2.bucket,
			fence,
			hub: 'test-cf-hub',
			holder: 'worker:cf-1',
			prefix: 'handoff',
			now: () => clock
		});
		await handoffMacBackupToWorker(fence, hub.store.dbId, hub.store.maxSeq());

		const tick = await workerRunner.tick();
		expect(tick.hourly.status).toBe('completed');
		expect(tick.daily?.status).toBe('completed');

		const unrelated = await fence.fence({
			job: 'model-status',
			action: 'acquire',
			holder: 'mac:primary-1',
			generation: 0,
			operation: 'mac-model-status-1'
		});
		expect(unrelated.allowed).toBe(true);

		const cur = await fence.status(backupJobName);
		const back = await fence.setOwner({
			job: backupJobName,
			owner: 'mac',
			generation: cur.generation
		});
		expect(back.allowed).toBe(true);
		clock += 3_600_000;
		expect((await workerRunner.runCadence('hourly')).status).toBe('skipped');
	} finally {
		hub.close();
	}
});

test('admin backup HTTP routes report status and verify snapshots', async () => {
	const hub = createDisposableHubStorage({
		node: 'test-cf-hub',
		dbId: 'synth-db-routes',
		now: () => baseMs
	});
	const r2 = createMockBackupBucket({ mock: true, bucketName: 'tracker-test-r2' });
	try {
		seedSyntheticHubState(hub, baseMs);
		const fence = new InMemoryJobFence({
			now: () => baseMs,
			initialOwners: { [backupJobName]: 'worker' }
		});
		const runner = new TrackerBackupJobRunner({
			storage: hub.storage,
			bucket: r2.bucket,
			fence,
			hub: 'test-cf-hub',
			holder: 'worker:cf-1',
			prefix: 'routes',
			now: () => baseMs
		});
		const deps = { runner, bucket: r2.bucket, prefix: 'routes' };
		const runRes = await routeAdminBackup(
			deps,
			'POST',
			'/admin/backup/run',
			JSON.stringify({ cadence: 'daily' })
		);
		expect(runRes?.status).toBe(200);
		const statusRes = await routeAdminBackup(deps, 'GET', '/admin/backup/status', '');
		expect(statusRes?.status).toBe(200);
		const verifyRes = await routeAdminBackup(
			deps,
			'POST',
			'/admin/backup/verify',
			JSON.stringify({ cadence: 'daily' })
		);
		expect(verifyRes?.status).toBe(200);
		const { daily } = await runner.status();
		const copy = await r2.bucket.get(daily!.key);
		const snapshot = JSON.parse(await copy!.text());
		r2.corruptObject(daily!.key, JSON.stringify({ ...snapshot, snapshotId: 'wrong' }));
		const alert = vi.spyOn(console, 'error').mockImplementation(() => {});
		try {
			const response = await routeAdminBackup(
				deps,
				'POST',
				'/admin/backup/verify',
				JSON.stringify({ cadence: 'daily' })
			);
			expect(response?.status).toBe(422);
			expect(alert).toHaveBeenCalledWith('Tracker backup verification failed', 'daily');
		} finally {
			alert.mockRestore();
		}
	} finally {
		hub.close();
	}
});
