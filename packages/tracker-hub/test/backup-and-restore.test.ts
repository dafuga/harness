import { expect, test } from 'vitest';
import {
	assertMockBackupAllowed,
	assertNonProductionBucket,
	compareHubStates,
	createMockBackupBucket,
	readLatestBackupPointer,
	restoreHubBackup,
	writeHubBackup
} from '../src/lib/projects-sessions/backup';
import { createDisposableHubStorage, seedSyntheticHubState } from './support/backupFixture';

const baseMs = Date.parse('2026-12-17T03:35:00.000Z');

test('mock-mode production guard refuses non-test runtime and production bucket names', () => {
	expect(() =>
		assertMockBackupAllowed({ mock: true, env: { NODE_ENV: 'production', VITEST: undefined } })
	).toThrow(/Vitest in test mode/);
	expect(() =>
		assertMockBackupAllowed({ mock: false, env: { NODE_ENV: 'test', VITEST: 'true' } })
	).toThrow(/Vitest in test mode/);
	expect(() => createMockBackupBucket({ mock: true, bucketName: 'tracker-prod-backups' })).toThrow(
		/production bucket/
	);
	expect(() => assertNonProductionBucket('tracker-live-r2')).toThrow(/production/);
	const mock = createMockBackupBucket({ mock: true, bucketName: 'tracker-test-r2' });
	expect(mock.logs[0]).toContain('[MOCK] Tracker backup (tracker-test-r2)');
});

test('writes hourly and daily snapshots and restores both into empty disposable stores with parity', async () => {
	const source = createDisposableHubStorage({
		node: 'test-cf-hub',
		dbId: 'synth-db-b6',
		now: () => baseMs
	});
	const hourlyTarget = createDisposableHubStorage({ node: 'restore-hourly', now: () => baseMs });
	const dailyTarget = createDisposableHubStorage({ node: 'restore-daily', now: () => baseMs });
	const r2 = createMockBackupBucket({ mock: true, bucketName: 'tracker-test-r2' });
	try {
		seedSyntheticHubState(source, baseMs);
		const opts = { hub: 'test-cf-hub', nowMs: baseMs, prefix: 'isolated-test' };
		const hourly = await writeHubBackup(source.storage, r2.bucket, { ...opts, cadence: 'hourly' });
		const daily = await writeHubBackup(source.storage, r2.bucket, { ...opts, cadence: 'daily' });
		expect(hourly.counts).toMatchObject({
			ops: 3,
			items: 2,
			item_notes: 1,
			machines: 1,
			runs: 1,
			pending: 1
		});
		expect(daily.maxSeq).toBe(3);

		const expectedParity = {
			dbIdMatch: true,
			cursorMatch: true,
			countsMatch: true,
			journalMatch: true,
			pendingMatch: true
		};
		const hReport = await restoreHubBackup(r2.bucket, hourlyTarget.storage, {
			cadence: 'hourly',
			prefix: 'isolated-test',
			nowMs: baseMs
		});
		const dReport = await restoreHubBackup(r2.bucket, dailyTarget.storage, {
			cadence: 'daily',
			prefix: 'isolated-test',
			nowMs: baseMs
		});
		expect(hReport.parity).toEqual(expectedParity);
		expect(dReport.parity).toEqual(expectedParity);
		expect((await compareHubStates(source.storage, hourlyTarget.storage, baseMs)).ok).toBe(true);
		expect((await compareHubStates(source.storage, dailyTarget.storage, baseMs)).ok).toBe(true);
	} finally {
		source.close();
		hourlyTarget.close();
		dailyTarget.close();
	}
});

test('rejects corrupt or partial snapshots and retains the previous good backup', async () => {
	const source = createDisposableHubStorage({
		node: 'test-cf-hub',
		dbId: 'synth-db-retain',
		now: () => baseMs
	});
	const target = createDisposableHubStorage({ node: 'restore-retain', now: () => baseMs });
	const tamperTarget = createDisposableHubStorage({ node: 'restore-tamper', now: () => baseMs });
	const r2 = createMockBackupBucket({ mock: true, bucketName: 'tracker-test-r2' });
	try {
		seedSyntheticHubState(source, baseMs);
		const good = await writeHubBackup(source.storage, r2.bucket, {
			cadence: 'hourly',
			hub: 'test-cf-hub',
			nowMs: baseMs,
			prefix: 'isolated-test'
		});
		r2.setFault('partial-write', 'isolated-test/snapshots/hourly/');
		await expect(
			writeHubBackup(source.storage, r2.bucket, {
				cadence: 'hourly',
				hub: 'test-cf-hub',
				nowMs: baseMs + 1000,
				prefix: 'isolated-test'
			})
		).rejects.toThrow(/corrupt backup snapshot/);
		r2.setFault('none');

		const pointer = await readLatestBackupPointer(r2.bucket, 'hourly', 'isolated-test');
		expect(pointer?.key).toBe(good.key);
		await restoreHubBackup(r2.bucket, target.storage, {
			cadence: 'hourly',
			prefix: 'isolated-test'
		});
		expect((await compareHubStates(source.storage, target.storage)).ok).toBe(true);

		const corruptKey = 'isolated-test/snapshots/hourly/tampered.json';
		r2.corruptObject(corruptKey, JSON.stringify({ version: 1, cadence: 'hourly', bad: true }));
		await expect(
			restoreHubBackup(r2.bucket, tamperTarget.storage, { cadence: 'hourly', key: corruptKey })
		).rejects.toThrow(/corrupt backup snapshot/);
		expect(tamperTarget.store.maxSeq()).toBe(0);
	} finally {
		source.close();
		target.close();
		tamperTarget.close();
	}
});

test('rotates old snapshots per retention limit and refuses restore into non-empty store', async () => {
	const source = createDisposableHubStorage({
		node: 'test-cf-hub',
		dbId: 'synth-db-rotate',
		now: () => baseMs
	});
	const r2 = createMockBackupBucket({ mock: true, bucketName: 'tracker-test-r2' });
	try {
		seedSyntheticHubState(source, baseMs);
		for (let hour = 0; hour < 4; hour++) {
			await writeHubBackup(source.storage, r2.bucket, {
				cadence: 'hourly',
				hub: 'test-cf-hub',
				nowMs: baseMs + hour * 3_600_000,
				prefix: 'rotate',
				retention: { hourly: 2 }
			});
		}
		expect(r2.keys().filter((k) => k.startsWith('rotate/snapshots/hourly/'))).toHaveLength(2);
		await expect(
			restoreHubBackup(r2.bucket, source.storage, { cadence: 'hourly', prefix: 'rotate' })
		).rejects.toThrow(/non-empty store/);
	} finally {
		source.close();
	}
});

test('restore rejects a different valid snapshot and a target with only pending work', async () => {
	const source = createDisposableHubStorage({ dbId: 'source' });
	const target = createDisposableHubStorage({ dbId: 'target' });
	const mock = createMockBackupBucket({ mock: true });
	try {
		seedSyntheticHubState(source, baseMs);
		const options = { cadence: 'hourly' as const, hub: 'fixture', nowMs: baseMs };
		const first = await writeHubBackup(source.storage, mock.bucket, options);
		const second = await writeHubBackup(source.storage, mock.bucket, {
			...options,
			nowMs: baseMs + 3600000
		});
		const original = await mock.bucket.get(second.key);
		const replacement = await mock.bucket.get(first.key);
		mock.corruptObject(second.key, await replacement!.text());
		const restore = () => restoreHubBackup(mock.bucket, target.storage, options);
		await expect(restore()).rejects.toThrow(/pointer mismatch/);
		expect(target.store.maxSeq()).toBe(0);
		mock.corruptObject(second.key, await original!.text());
		target.storage.sql.exec("INSERT INTO pending_state VALUES ('local','test','{}',0)");
		await expect(restore()).rejects.toThrow(/non-empty store/);
		expect(target.store.maxSeq()).toBe(0);
	} finally {
		source.close();
		target.close();
	}
});

test('rolls back the entire restore if the target loses a machine row', async () => {
	const source = createDisposableHubStorage({ dbId: 'source' });
	const target = createDisposableHubStorage({ dbId: 'target' });
	const mock = createMockBackupBucket({ mock: true });
	try {
		seedSyntheticHubState(source, baseMs);
		const options = { cadence: 'daily' as const, hub: 'fixture', nowMs: baseMs };
		await writeHubBackup(source.storage, mock.bucket, options);
		target.storage.sql.exec(
			'CREATE TRIGGER drop_machine BEFORE INSERT ON machines BEGIN SELECT RAISE(IGNORE); END'
		);
		await expect(restoreHubBackup(mock.bucket, target.storage, options)).rejects.toThrow(
			/restore parity mismatch/
		);
		expect(target.store.maxSeq()).toBe(0);
		expect(target.store.importStatus().db_id).toBe('target');
	} finally {
		source.close();
		target.close();
	}
});
