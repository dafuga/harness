import {
	chmodSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	statSync,
	symlinkSync,
	writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, test } from 'vitest';
import {
	rollbackTrackerSpoke,
	switchTrackerSpoke
} from '../../scripts/tracker-hub-migration/spokeSwitch';

const tempDirs: string[] = [];

function writePrivate(path: string, content: string): string {
	writeFileSync(path, content, { mode: 0o600 });
	return path;
}

function writeFakeSpokeConfig(
	configDir: string,
	dbPath: string,
	fencePath: string,
	syncSecretFile: string
): string {
	return writePrivate(
		join(configDir, 'tracker.json'),
		JSON.stringify(
			{
				version: 1,
				role: 'spoke',
				node: 'dcnuc3',
				database: dbPath,
				apiPort: 49301,
				legacyFenceFile: fencePath,
				syncSecretFile,
				autolaunch: { enabled: true },
				upstream: { url: 'http://127.0.0.1:7701' }
			},
			null,
			'\t'
		) + '\n'
	);
}

function setupFakeHome() {
	const home = mkdtempSync(join(tmpdir(), 'tracker-spoke-switch-'));
	tempDirs.push(home);
	const configDir = join(home, '.config', 'harness');
	const dataDir = join(home, '.local', 'share', 'tracker');
	mkdirSync(configDir, { recursive: true, mode: 0o700 });
	mkdirSync(dataDir, { recursive: true, mode: 0o700 });

	const dbPath = writePrivate(join(dataDir, 'tracker.db'), 'fake-sqlite-bytes');
	const fencePath = writePrivate(
		join(configDir, 'tracker-legacy-fence.json'),
		JSON.stringify({
			version: 1,
			checkpoint: 'chk1',
			legacyAutostart: 'disabled',
			node: 'dcnuc3',
			role: 'spoke',
			database: dbPath,
			apiPort: 49301
		})
	);
	const oldSecretPath = writePrivate(
		join(configDir, 'tracker-sync.secret'),
		'old-secret-value-0123456789abcdef0123456789abcdef\n'
	);
	const newSecretPath = writePrivate(
		join(configDir, 'tracker-sync-cf.secret'),
		'new-secret-value-fedcba9876543210fedcba9876543210\n'
	);
	const accessPath = writePrivate(
		join(configDir, 'tracker-access-cf.json'),
		JSON.stringify({ clientId: 'cf-client-id-secret', clientSecret: 'cf-client-secret-value' })
	);
	const uiHostPath = writePrivate(join(configDir, 'ui-render-host.json'), '{"host":"dcnuc3"}\n');
	const offlineFlagPath = writePrivate(join(configDir, 'nuc-offline-worker.enabled'), '');
	const configPath = writeFakeSpokeConfig(configDir, dbPath, fencePath, oldSecretPath);
	const siblingFiles = [
		dbPath,
		fencePath,
		oldSecretPath,
		newSecretPath,
		accessPath,
		uiHostPath,
		offlineFlagPath
	];
	return {
		configDir,
		configPath,
		oldSecretPath,
		newSecretPath,
		accessPath,
		fencePath,
		dbPath,
		siblingFiles
	};
}

function snapshotFiles(paths: readonly string[]) {
	return paths.map((file) => ({
		file,
		content: readFileSync(file, 'utf8'),
		mode: statSync(file).mode & 0o777
	}));
}

afterEach(() => {
	while (tempDirs.length) rmSync(tempDirs.pop()!, { recursive: true, force: true });
});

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
