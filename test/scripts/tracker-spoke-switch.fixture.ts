import { mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const tempDirs: string[] = [];

export function writePrivate(path: string, content: string): string {
	writeFileSync(path, content, { mode: 0o600 });
	return path;
}

export function cleanupTempDirs(): void {
	while (tempDirs.length) rmSync(tempDirs.pop()!, { recursive: true, force: true });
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

function writeSpokeFixtures(configDir: string, dataDir: string) {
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
	return {
		dbPath,
		fencePath,
		oldSecretPath,
		newSecretPath,
		accessPath,
		uiHostPath,
		offlineFlagPath
	};
}

export function setupFakeHome() {
	const home = mkdtempSync(join(tmpdir(), 'tracker-spoke-switch-'));
	tempDirs.push(home);
	const configDir = join(home, '.config', 'harness');
	const dataDir = join(home, '.local', 'share', 'tracker');
	mkdirSync(configDir, { recursive: true, mode: 0o700 });
	mkdirSync(dataDir, { recursive: true, mode: 0o700 });
	const files = writeSpokeFixtures(configDir, dataDir);
	const configPath = writeFakeSpokeConfig(
		configDir,
		files.dbPath,
		files.fencePath,
		files.oldSecretPath
	);
	const siblingFiles = [
		files.dbPath,
		files.fencePath,
		files.oldSecretPath,
		files.newSecretPath,
		files.accessPath,
		files.uiHostPath,
		files.offlineFlagPath
	];
	return { configDir, configPath, ...files, siblingFiles };
}

export function snapshotFiles(paths: readonly string[]) {
	return paths.map((file) => ({
		file,
		content: readFileSync(file, 'utf8'),
		mode: statSync(file).mode & 0o777
	}));
}
