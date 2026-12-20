import { expect, test } from 'vitest';
import {
	createPlatformReleasesStore,
	platformReleaseInputSchema
} from '../../src/routes/api/projects/[project]/apps/platformReleasesStore';
import { overviewKey } from '../../src/routes/api/tracker-overview/trackerOverviewCache';
import type { OverviewBucket } from '../../src/routes/api/tracker-overview/trackerOverviewCache.types';
import { OTHER, OWNER, overviewFixture } from '../support/trackerOverviewFixture';

async function shaHex(value: string): Promise<string> {
	const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
	return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function releaseKey(ownerId: string, projectId: string, platform: string): Promise<string> {
	const ownerFile = (await overviewKey(ownerId))
		.split('/')
		.at(-1)!
		.replace(/\.json$/, '');
	const [proj, plat] = await Promise.all([shaHex(projectId), shaHex(platform)]);
	return `apps-server/v1/${ownerFile}/platform-releases/${proj}/${plat}.json`;
}

const iosBase = {
	version: '1.2.0',
	build: 'Build 431, TestFlight',
	recordedAt: '2026-12-20T18:00:00.000Z',
	status: 'Live',
	idempotencyKey: 'ios-rel-0001'
};

test('release schema uses strictObject, requires a signal, and never invents a version', () => {
	const valid = {
		recordedAt: '2026-12-20T18:00:00.000Z',
		build: 'Build 431, TestFlight',
		status: 'Live'
	};
	expect(platformReleaseInputSchema.safeParse(valid).success).toBe(true);
	expect(
		platformReleaseInputSchema.safeParse({
			recordedAt: '2026-12-20T18:00:00.000Z',
			ownerId: 'spoof'
		}).success
	).toBe(false);
	expect(
		platformReleaseInputSchema.safeParse({ recordedAt: '2026-12-20T18:00:00.000Z' }).success
	).toBe(false);
	expect(
		platformReleaseInputSchema.safeParse({ recordedAt: 'not-a-date', version: '1.0' }).success
	).toBe(false);
});

test('store handles idempotency, conflict detection, and latest recordedAt winning', async () => {
	const f = overviewFixture();
	const store = createPlatformReleasesStore(f.bucket as unknown as OverviewBucket, OWNER.id);
	expect(
		await store.recordRelease({ projectId: 'harness', platform: 'ios', release: iosBase })
	).toMatchObject({
		ok: true,
		applied: true,
		replayed: false
	});
	expect(
		await store.recordRelease({ projectId: 'harness', platform: 'ios', release: iosBase })
	).toMatchObject({
		ok: true,
		applied: false,
		replayed: true
	});
	const conflict = await store.recordRelease({
		projectId: 'harness',
		platform: 'ios',
		release: { ...iosBase, version: '1.2.1', recordedAt: '2026-12-20T19:00:00.000Z' }
	});
	expect(conflict).toMatchObject({ ok: false, code: 'idempotency-conflict' });
	const older = await store.recordRelease({
		projectId: 'harness',
		platform: 'ios',
		release: {
			version: '1.1.0',
			build: 'Build 420',
			recordedAt: '2026-12-19T12:00:00.000Z',
			status: 'Update ready'
		}
	});
	expect(older).toMatchObject({
		ok: true,
		applied: false,
		replayed: false,
		record: { version: '1.2.0' }
	});
});

test('store isolates owners/projects and fails closed on tampered records', async () => {
	const f = overviewFixture();
	const bucket = f.bucket as unknown as OverviewBucket;
	const ownerStore = createPlatformReleasesStore(bucket, OWNER.id);
	const otherStore = createPlatformReleasesStore(bucket, OTHER.id);
	await ownerStore.recordRelease({ projectId: 'harness', platform: 'ios', release: iosBase });
	expect(await otherStore.listReleases('harness')).toEqual([]);
	expect(await ownerStore.listReleases('other-project')).toEqual([]);
	await f.bucket.put(
		await releaseKey(OWNER.id, 'harness', 'macos'),
		JSON.stringify({
			ownerId: OTHER.id,
			projectId: 'harness',
			platform: 'macos',
			version: '9.9.9',
			build: 'tampered',
			recordedAt: '2026-12-20T20:00:00.000Z',
			status: 'Live'
		})
	);
	expect(await ownerStore.getRelease('harness', 'macos')).toBeNull();
	expect((await ownerStore.listReleases('harness')).map((r) => r.platform)).toEqual(['ios']);
});
