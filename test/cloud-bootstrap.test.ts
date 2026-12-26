import { spawnSync } from 'node:child_process';
import { mkdir, readdir, readFile, realpath, stat, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import { withTempDir } from './support/temporary';

const scriptPath = fileURLToPath(new URL('../scripts/cloud-bootstrap.sh', import.meta.url));
const fakeSecret = 'synthetic-secret-never-log-9f8e7d6c';

function fakeBunScript(logFile: string, checkout: string): string {
	return [
		'#!/bin/sh',
		'set -eu',
		`printf '%s\\n' "$*" >> '${logFile}'`,
		'if [ "${1:-}" = "install" ]; then',
		`  test "$(pwd -P)" = '${checkout}'`,
		'  exit "${BUN_INSTALL_STATUS:-0}"',
		'fi',
		'if [ "${1:-}" = "run" ]; then',
		'  case "${3:-}" in',
		'    --version) printf "0.1.5-mock\\n" ;;',
		'    tracker) printf "Usage: tracker <command>\\n" ;;',
		'    *) exit 1 ;;',
		'  esac',
		'  exit 0',
		'fi',
		'exit 0'
	].join('\n');
}

async function createFakeHome(fixture: string) {
	const home = join(fixture, 'home');
	const binDir = join(home, '.local', 'bin');
	const trackerDir = join(home, '.config', 'tracker');
	await mkdir(binDir, { recursive: true });
	await mkdir(trackerDir, { recursive: true });
	await writeFile(join(binDir, 'keep-me'), 'sibling-bin\n');
	await writeFile(join(trackerDir, 'untouched'), 'sibling-config\n');
	await writeFile(join(home, '.bashrc'), '# existing rc\n');
	return { home, binDir, trackerDir };
}

async function assertFailedDownload(fixture: string, home: string, binDir: string) {
	const marker = join(home, 'partial-install');
	await writeFile(
		join(binDir, 'curl'),
		`#!/bin/sh
printf '%s\\n' 'touch "$HOME/partial-install"'
exit 23
`,
		{ mode: 0o700 }
	);
	for (const shell of ['sh', 'bash']) {
		const result = spawnSync(shell, [scriptPath], {
			cwd: fixture,
			env: { HOME: home, PATH: binDir + ':/usr/bin:/bin' }
		});
		await expect(stat(marker)).rejects.toMatchObject({ code: 'ENOENT' });
		expect(result.status).toBe(23);
	}
}

test('cloud bootstrap installs bun if absent, links shims idempotently, preserves siblings, and leaks no secrets', () =>
	withTempDir('harness-cloud-bootstrap-', async (fixture) => {
		const root = await realpath(join(dirname(scriptPath), '..'));
		const { home, binDir, trackerDir } = await createFakeHome(fixture);
		await assertFailedDownload(fixture, home, binDir);
		const bunLog = join(fixture, 'bun.log');
		const installCount = join(fixture, 'install.count');
		const bunStub = join(fixture, 'bun-stub.sh');
		await writeFile(bunStub, `${fakeBunScript(bunLog, root)}\n`, { mode: 0o700 });

		const installCmd = [
			`mkdir -p "${home}/.bun/bin"`,
			`cp "${bunStub}" "${home}/.bun/bin/bun"`,
			`chmod 700 "${home}/.bun/bin/bun"`,
			`printf '1\\n' >> "${installCount}"`
		].join(' && ');

		const baseEnv = {
			HOME: home,
			PATH: '/usr/bin:/bin',
			HARNESS_BUN_INSTALL_CMD: installCmd,
			GITHUB_TOKEN: fakeSecret,
			CLOUDFLARE_API_TOKEN: fakeSecret,
			TRACKER_SYNC_SECRET: fakeSecret
		};

		const first = spawnSync('sh', [scriptPath], { cwd: fixture, encoding: 'utf8', env: baseEnv });
		expect(first.status, first.stderr).toBe(0);
		expect(first.stdout).toContain('cloud-bootstrap: ready');
		expect(first.stdout).toContain('harness=0.1.5-mock');
		expect(first.stdout + first.stderr).not.toContain(fakeSecret);

		const second = spawnSync('sh', [scriptPath], { cwd: fixture, encoding: 'utf8', env: baseEnv });
		expect(second.status, second.stderr).toBe(0);

		expect((await readFile(installCount, 'utf8')).trim().split('\n')).toHaveLength(1);
		expect(await readFile(join(binDir, 'keep-me'), 'utf8')).toBe('sibling-bin\n');
		expect(await readFile(join(trackerDir, 'untouched'), 'utf8')).toBe('sibling-config\n');
		expect(await readFile(join(home, '.bashrc'), 'utf8')).toBe('# existing rc\n');

		for (const name of ['harness', 'tracker']) {
			const content = await readFile(join(binDir, name), 'utf8');
			expect(content).not.toContain(fakeSecret);
			expect((await stat(join(binDir, name))).mode & 0o111).toBeGreaterThan(0);
		}
		const calls = (await readFile(bunLog, 'utf8')).trim().split('\n');
		expect(
			calls.filter((line) => line === 'install --frozen-lockfile --network-concurrency 1')
		).toHaveLength(2);
		expect(calls.filter((line) => line.endsWith('src/cli/index.ts --version'))).toHaveLength(2);
		expect(calls.filter((line) => line.endsWith('src/cli/index.ts tracker help'))).toHaveLength(2);
	}));

test('cloud bootstrap --with-browser delegates to cloud-setup.sh and errors fail cleanly', () =>
	withTempDir('harness-cloud-bootstrap-browser-', async (fixture) => {
		const root = await realpath(join(dirname(scriptPath), '..'));
		const { home, binDir } = await createFakeHome(fixture);
		const bunLog = join(fixture, 'bun.log');
		const bunBinDir = join(fixture, 'fake-bun');
		await mkdir(bunBinDir, { recursive: true });
		await writeFile(join(bunBinDir, 'bun'), `${fakeBunScript(bunLog, root)}\n`, { mode: 0o700 });

		const withBrowser = spawnSync('sh', [scriptPath, '--with-browser', '--bin-dir', binDir], {
			cwd: fixture,
			encoding: 'utf8',
			env: { HOME: home, PATH: `${bunBinDir}:/usr/bin:/bin` }
		});
		expect(withBrowser.status, withBrowser.stderr).toBe(0);
		const calls = (await readFile(bunLog, 'utf8')).trim().split('\n');
		expect(calls).toContain('install --frozen-lockfile --network-concurrency 1');
		expect(calls).toContain('node_modules/playwright/cli.js install --only-shell chromium');

		const unknown = spawnSync('sh', [scriptPath, '--bogus'], {
			cwd: fixture,
			encoding: 'utf8',
			env: { HOME: home, PATH: `${bunBinDir}:/usr/bin:/bin` }
		});
		expect(unknown.status).toBe(2);

		const failedInstall = spawnSync('sh', [scriptPath], {
			cwd: fixture,
			encoding: 'utf8',
			env: { HOME: home, PATH: `${bunBinDir}:/usr/bin:/bin`, BUN_INSTALL_STATUS: '29' }
		});
		expect(failedInstall.status).toBe(29);
		expect((await readdir(binDir)).filter((name) => name.includes('.tmp.'))).toEqual([]);
	}));

test('fresh cloud shim selects the native CLI before enrollment', { timeout: 20000 }, () =>
	withTempDir('duet-native-', async (fixture) => {
		const { home, binDir } = await createFakeHome(fixture);
		const bun = spawnSync('which', ['bun'], { encoding: 'utf8' }).stdout.trim();
		expect(bun).toBeTruthy();
		await writeFile(
			join(binDir, 'bun'),
			`#!/bin/sh
if [ "$1" = install ]; then exit 0; fi
exec "${bun}" "$@"
`,
			{ mode: 0o700 }
		);
		const env = { HOME: home, PATH: binDir + ':/usr/bin:/bin' };
		const run = spawnSync('sh', [scriptPath], { env, cwd: fixture, encoding: 'utf8' });
		expect(run.status, run.stderr).toBe(0);
		expect(
			spawnSync(join(binDir, 'tracker'), ['help'], { env, encoding: 'utf8' }).stdout
		).toContain('Native commands');
		expect(await readFile(join(binDir, 'keep-me'), 'utf8')).toBe('sibling-bin\n');
	})
);
