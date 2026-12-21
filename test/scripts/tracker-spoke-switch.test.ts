import { chmodSync, readFileSync, statSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, expect, test } from 'vitest';
import {
	rollbackTrackerSpoke,
	switchTrackerSpoke
} from '../../scripts/tracker-hub-migration/spokeSwitch';
import {
	cleanupTempDirs,
	setupFakeHome,
	snapshotFiles,
	writePrivate
} from './tracker-spoke-switch.fixture';

afterEach(cleanupTempDirs);

test('switches upstream + Access + HMAC with backup and rollback without touching sibling files', () => {
	const fixture = setupFakeHome();
	const originalConfig = readFileSync(fixture.configPath, 'utf8');
	const siblingsBefore = snapshotFiles(fixture.siblingFiles);

	const switched = switchTrackerSpoke({
		configPath: fixture.configPath,
		url: 'https://tracker-sync.novaylo.com',
		accessFile: fixture.accessPath,
		syncSecretFile: fixture.newSecretPath,
		nodeScoped: true,
		tag: 'cutover',
		now: () => new Date('2026-12-17T17:10:00.000Z')
	});

	expect(switched.backupPath).toBe(join(fixture.configDir, 'tracker.json.bak-cutover-1797527400'));
	expect(JSON.stringify(switched)).not.toMatch(
		/cf-client-id-secret|cf-client-secret-value|new-secret-value/
	);
	expect(statSync(fixture.configPath).mode & 0o777).toBe(0o600);
	expect(statSync(switched.backupPath!).mode & 0o777).toBe(0o600);
	expect(readFileSync(switched.backupPath!, 'utf8')).toBe(originalConfig);

	const updated = JSON.parse(readFileSync(fixture.configPath, 'utf8')) as Record<string, unknown>;
	expect(updated).toMatchObject({
		role: 'spoke',
		node: 'dcnuc3',
		apiPort: 49301,
		syncSecretFile: fixture.newSecretPath,
		autolaunch: { enabled: true },
		upstream: {
			url: 'https://tracker-sync.novaylo.com',
			accessFile: fixture.accessPath,
			nodeScoped: true
		}
	});
	expect(snapshotFiles(fixture.siblingFiles)).toEqual(siblingsBefore);

	const rolled = rollbackTrackerSpoke({
		configPath: fixture.configPath,
		backupPath: switched.backupPath!
	});
	expect(rolled.restored.url).toBe('http://127.0.0.1:7701');
	expect(readFileSync(fixture.configPath, 'utf8')).toBe(originalConfig);
	expect(statSync(fixture.configPath).mode & 0o777).toBe(0o600);
	expect(snapshotFiles(fixture.siblingFiles)).toEqual(siblingsBefore);
});

test('supports dry-run without modifying tracker.json or creating backups', () => {
	const fixture = setupFakeHome();
	const originalConfig = readFileSync(fixture.configPath, 'utf8');
	const siblingsBefore = snapshotFiles(fixture.siblingFiles);

	const result = switchTrackerSpoke({
		configPath: fixture.configPath,
		url: 'https://tracker-sync.novaylo.com',
		accessFile: fixture.accessPath,
		dryRun: true
	});
	expect(result.dryRun).toBe(true);
	expect(result.backupPath).toBeUndefined();
	expect(readFileSync(fixture.configPath, 'utf8')).toBe(originalConfig);
	expect(snapshotFiles(fixture.siblingFiles)).toEqual(siblingsBefore);
});

test('refuses hub configs, HTTP with Access file, world-readable secrets, and symlinks', () => {
	const fixture = setupFakeHome();
	const siblingsBefore = snapshotFiles(fixture.siblingFiles);

	expect(() =>
		switchTrackerSpoke({
			configPath: fixture.configPath,
			url: 'http://127.0.0.1:8787',
			accessFile: fixture.accessPath
		})
	).toThrow(/HTTPS/);

	chmodSync(fixture.newSecretPath, 0o644);
	expect(() =>
		switchTrackerSpoke({
			configPath: fixture.configPath,
			url: 'https://tracker-sync.novaylo.com',
			syncSecretFile: fixture.newSecretPath
		})
	).toThrow(/private file/);
	chmodSync(fixture.newSecretPath, 0o600);

	const linkPath = join(fixture.configDir, 'tracker-link.json');
	symlinkSync(fixture.configPath, linkPath);
	expect(() =>
		switchTrackerSpoke({ configPath: linkPath, url: 'https://tracker-sync.novaylo.com' })
	).toThrow();

	const hubConfigPath = writePrivate(
		join(fixture.configDir, 'hub-tracker.json'),
		JSON.stringify({
			version: 1,
			role: 'hub',
			node: 'daniel-primary-mbp',
			database: fixture.dbPath,
			apiPort: 49301,
			syncPort: 49302,
			legacyFenceFile: fixture.fencePath,
			syncSecretFile: fixture.oldSecretPath
		})
	);
	expect(() =>
		switchTrackerSpoke({ configPath: hubConfigPath, url: 'https://tracker-sync.novaylo.com' })
	).toThrow(/Refusing to switch non-spoke config/);
	expect(snapshotFiles(fixture.siblingFiles)).toEqual(siblingsBefore);
});
