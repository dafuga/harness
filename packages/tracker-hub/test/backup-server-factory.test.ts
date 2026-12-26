import { expect, test } from 'vitest';
import {
	BackupServerFactory,
	backupJobName,
	createMockBackupBucket,
	InMemoryJobFence,
	routeAdminBackup,
	TrackerBackupJobRunner,
	writeHubBackup
} from '../src/lib/projects-sessions/backup';
import { createDisposableHubStorage, seedSyntheticHubState } from './support/backupFixture';

const baseMs = Date.parse('2026-12-26T05:00:00.000Z');

test('BackupServerFactory runs verify-snapshot -> check-restore-target -> report-summary without leaking row data', async () => {
	const source = createDisposableHubStorage({
		node: 'test-cf-hub',
		dbId: 'synth-db-line',
		now: () => baseMs
	});
	const empty = createDisposableHubStorage({ node: 'restore-empty', now: () => baseMs });
	const r2 = createMockBackupBucket({ mock: true, bucketName: 'tracker-test-r2' });
	try {
		seedSyntheticHubState(source, baseMs);
		const written = await writeHubBackup(source.storage, r2.bucket, {
			cadence: 'daily',
			hub: 'test-cf-hub',
			nowMs: baseMs,
			prefix: 'line-test'
		});
		const stored = await r2.bucket.get(written.key);
		const raw = await stored!.text();
		const pointer = {
			cadence: 'daily' as const,
			snapshotId: written.snapshotId,
			key: written.key,
			takenAt: new Date(baseMs).toISOString(),
			db_id: written.db_id,
			maxSeq: written.maxSeq,
			checksum: written.checksum,
			size: written.size,
			counts: written.counts
		};

		const verified = await BackupServerFactory.open(raw, pointer);
		expect(BackupServerFactory.emptyTarget(empty.storage.sql)).toBe(true);
		expect(BackupServerFactory.emptyTarget(source.storage.sql)).toBe(false);

		const summary = BackupServerFactory.summary(verified);
		expect(summary).toEqual({
			ok: true,
			cadence: 'daily',
			snapshotId: written.snapshotId,
			takenAt: new Date(baseMs).toISOString(),
			db_id: 'synth-db-line',
			maxSeq: 3,
			counts: written.counts,
			checksum: written.checksum
		});
		expect('payload' in summary).toBe(false);

		await expect(
			BackupServerFactory.open(raw, { ...pointer, maxSeq: pointer.maxSeq + 1 })
		).rejects.toThrow(/backup pointer mismatch/);
	} finally {
		source.close();
		empty.close();
	}
});

test('routeAdminBackup uses private uncached JSON replies and omits row data from verify responses', async () => {
	const hub = createDisposableHubStorage({
		node: 'test-cf-hub',
		dbId: 'synth-db-http',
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
			prefix: 'http',
			now: () => baseMs
		});
		const deps = { runner, bucket: r2.bucket, prefix: 'http' };

		const bad = await routeAdminBackup(deps, 'POST', '/admin/backup/verify', '{"cadence":"bad"}');
		expect(bad?.status).toBe(400);
		expect(bad?.headers.get('cache-control')).toBe('private, no-store');
		expect(bad?.headers.get('x-content-type-options')).toBe('nosniff');

		await routeAdminBackup(deps, 'POST', '/admin/backup/run', '{"cadence":"hourly"}');
		const verified = await routeAdminBackup(
			deps,
			'POST',
			'/admin/backup/verify',
			'{"cadence":"hourly"}'
		);
		expect(verified?.status).toBe(200);
		expect(verified?.headers.get('cache-control')).toBe('private, no-store');
		const body = (await verified?.json()) as Record<string, unknown>;
		expect(body.ok).toBe(true);
		expect(body.takenAt).toBe(new Date(baseMs).toISOString());
		expect(body.payload).toBeUndefined();
	} finally {
		hub.close();
	}
});
