import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from 'vitest';
import { HARNESS_PLATFORM_EVIDENCE } from '../../src/lib/factories/PlatformsServerFactory.data';
import {
	getProjectPlatform,
	isPlatformId,
	listProjectPlatforms
} from '../../src/lib/factories/PlatformsServerFactory';

const REPO_ROOT = resolve(import.meta.dirname, '../../../..');

test('every Harness platform path and all 16 adapter source files exist in the repository', () => {
	expect(HARNESS_PLATFORM_EVIDENCE.map((p) => p.id)).toEqual([
		'ios',
		'macos',
		'web',
		'worker',
		'cli',
		'android'
	]);
	const allAdapters = HARNESS_PLATFORM_EVIDENCE.flatMap((p) => p.adapters);
	expect(allAdapters).toHaveLength(16);
	for (const adapter of allAdapters) {
		const abs = resolve(REPO_ROOT, adapter.path);
		expect(existsSync(abs), `missing adapter file: ${adapter.path}`).toBe(true);
		const text = readFileSync(abs, 'utf8');
		expect(text, `symbol ${adapter.id} missing in ${adapter.path}`).toContain(adapter.id);
	}
	expect(existsSync(resolve(REPO_ROOT, 'packages/desktop/ios'))).toBe(true);
	expect(existsSync(resolve(REPO_ROOT, 'packages/desktop'))).toBe(true);
	expect(existsSync(resolve(REPO_ROOT, 'packages/hub'))).toBe(true);
	expect(existsSync(resolve(REPO_ROOT, 'packages/relay'))).toBe(true);
	expect(existsSync(resolve(REPO_ROOT, 'packages/tracker-hub'))).toBe(true);
	expect(existsSync(resolve(REPO_ROOT, 'packages/e2e-gate'))).toBe(true);
	expect(existsSync(resolve(REPO_ROOT, 'packages/desktop/android'))).toBe(false);
});

test('returns exact prototype shape with null release fields when unknown and android not set up', () => {
	const result = listProjectPlatforms({ projectId: 'harness', revision: 'abc123' });
	expect(result.ok).toBe(true);
	if (!result.ok) return;
	expect(Object.keys(result.data).sort()).toEqual(['platforms', 'projectId', 'revision']);
	expect(result.data.projectId).toBe('harness');
	expect(result.data.revision).toBe('abc123');
	for (const platform of result.data.platforms) {
		expect(Object.keys(platform).sort()).toEqual([
			'adapters',
			'build',
			'description',
			'id',
			'name',
			'path',
			'recordedAt',
			'status',
			'technology',
			'version'
		]);
		expect(platform.version).toBeNull();
		expect(platform.build).toBeNull();
		expect(platform.recordedAt).toBeNull();
		expect(typeof platform.status).toBe('string');
		for (const adapter of platform.adapters) {
			expect(Object.keys(adapter).sort()).toEqual(['description', 'id', 'name', 'path']);
		}
	}
	const android = result.data.platforms.find((p) => p.id === 'android');
	expect(android?.status).toBe('Not set up');
	expect(android?.path).toBe('Nothing yet');
	const web = result.data.platforms.find((p) => p.id === 'web');
	expect(web?.status).toBe('Release unknown');
});

test('populates real web release data from AppsProjectRecord and retains explicit release data', () => {
	const result = listProjectPlatforms({
		projectId: 'harness',
		revision: '0.1.5-deadbeef.1700000000000',
		releaseSource: {
			environments: [
				{ environment: 'staging', version: '0.1.6', health: 'healthy' },
				{ environment: 'production', version: '0.1.5', health: 'unknown' }
			],
			builds: [{ version: '0.1.5', commit: 'deadbeef', builtAt: '2026-12-20T12:00:00.000Z' }]
		},
		releases: [
			{
				platform: 'ios',
				version: '1.0',
				build: '20261123203844',
				recordedAt: '2026-11-23T20:38:44.000Z',
				status: 'App store unavailable',
				appStoreUnavailable: true
			}
		]
	});
	expect(result.ok).toBe(true);
	if (!result.ok) return;
	expect(result.data.platforms.find((p) => p.id === 'web')).toMatchObject({
		status: 'Live',
		version: '0.1.5',
		build: 'deadbeef',
		recordedAt: '2026-12-20T12:00:00.000Z'
	});
	expect(result.data.platforms.find((p) => p.id === 'ios')).toMatchObject({
		status: 'App store unavailable',
		version: '1.0',
		build: '20261123203844',
		recordedAt: '2026-11-23T20:38:44.000Z'
	});
	const macos = result.data.platforms.find((p) => p.id === 'macos');
	expect(macos?.version).toBeNull();
	expect(macos?.build).toBeNull();
	expect(macos?.recordedAt).toBeNull();
});

test('scopes single platform lookup, enforces commit match, and isolates non-harness projects', () => {
	expect(isPlatformId('ios')).toBe(true);
	expect(isPlatformId('windows')).toBe(false);

	const mismatch = listProjectPlatforms({
		projectId: 'harness',
		revision: 'rev-a',
		expectedCommit: 'rev-b'
	});
	expect(mismatch).toEqual({
		ok: false,
		code: 'PROJECT_COMMIT_MISMATCH',
		message: 'Requested commit does not match current project revision.'
	});

	const one = getProjectPlatform({ projectId: 'harness', revision: 'rev-a' }, 'worker');
	expect(one.ok).toBe(true);
	if (one.ok) {
		expect(one.data.platform.id).toBe('worker');
		expect(one.data.platform.adapters.map((a) => a.id)).toEqual([
			'RemoteHostObject',
			'AccountSyncObject',
			'TrackerHubObject'
		]);
	}

	const unknown = getProjectPlatform({ projectId: 'harness', revision: 'rev-a' }, 'windows');
	expect(unknown.ok).toBe(false);
	if (!unknown.ok) expect(unknown.code).toBe('PROJECT_NOT_FOUND');

	const imported = listProjectPlatforms({ projectId: 'buildflexity', revision: 'a'.repeat(64) });
	expect(imported).toEqual({
		ok: true,
		data: { projectId: 'buildflexity', revision: 'a'.repeat(64), platforms: [] }
	});

	const importedDetail = getProjectPlatform(
		{ projectId: 'buildflexity', revision: 'a'.repeat(64) },
		'ios'
	);
	expect(importedDetail.ok).toBe(false);
});

test('picks the latest recordedAt when duplicate explicit releases or stale web override arrive', () => {
	const result = listProjectPlatforms({
		projectId: 'harness',
		revision: 'rev-a',
		releaseSource: {
			environments: [{ environment: 'production', version: '0.1.5', health: 'healthy' }],
			builds: [{ version: '0.1.5', commit: 'b'.repeat(40), builtAt: '2026-12-20T12:00:00.000Z' }]
		},
		releases: [
			{
				platform: 'ios',
				version: '1.2',
				build: 'Build 431, TestFlight',
				recordedAt: '2026-12-20T15:00:00.000Z',
				status: 'Live'
			},
			{
				platform: 'ios',
				version: '1.1',
				build: 'Build 420, TestFlight',
				recordedAt: '2026-12-19T10:00:00.000Z',
				status: 'Update ready'
			},
			{
				platform: 'web',
				version: '0.1.4',
				build: 'c'.repeat(40),
				recordedAt: '2026-12-18T10:00:00.000Z',
				status: 'Update ready'
			},
			{
				platform: 'cli',
				version: null,
				build: 'd'.repeat(40),
				recordedAt: '2026-12-20T14:00:00.000Z',
				status: 'Release unknown'
			}
		]
	});
	expect(result.ok).toBe(true);
	if (!result.ok) return;
	expect(result.data.platforms.find((p) => p.id === 'ios')).toMatchObject({
		version: '1.2',
		build: 'Build 431, TestFlight',
		recordedAt: '2026-12-20T15:00:00.000Z',
		status: 'Live'
	});
	expect(result.data.platforms.find((p) => p.id === 'web')).toMatchObject({
		version: '0.1.5',
		build: 'b'.repeat(40),
		recordedAt: '2026-12-20T12:00:00.000Z',
		status: 'Live'
	});
	expect(result.data.platforms.find((p) => p.id === 'cli')).toMatchObject({
		version: null,
		build: 'd'.repeat(40),
		recordedAt: '2026-12-20T14:00:00.000Z',
		status: 'Release unknown'
	});
});
