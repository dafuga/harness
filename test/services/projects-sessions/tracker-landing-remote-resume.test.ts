import { execFileSync } from 'node:child_process';
import {
	chmodSync,
	existsSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { expect, test } from 'vitest';
import { trackerLandingGit } from '../../../src/commands/projects-sessions/tracker-command/trackerLandingGit';

function git(cwd: string, ...args: string[]) {
	return execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
}

// A fake "ssh" that runs the remote script on this machine under a fake HOME. The first
// connection drops (exit 255, "Broken pipe") while the remote check is still running.
function droppingFixture(alwaysDrop = false, fault = '') {
	const folder = mkdtempSync(join(tmpdir(), 'harness-land-drop-'));
	const repo = join(folder, 'home', 'projects', 'harness');
	const origin = join(folder, 'origin.git');
	const bin = join(folder, 'home', '.bun', 'bin');
	const runs = join(folder, 'runs.log');
	const release = join(folder, 'release');
	for (const dir of [origin, bin, join(folder, 'tmp'), join(repo, 'scripts')])
		mkdirSync(dir, { recursive: true });
	git(origin, 'init', '-q', '--bare');
	git(repo, 'init', '-q', '-b', 'main');
	git(repo, 'config', 'user.name', 'Test');
	git(repo, 'config', 'user.email', 'test@example.invalid');
	git(repo, 'remote', 'add', 'origin', origin);
	writeFileSync(
		join(repo, 'package.json'),
		JSON.stringify({ private: true, scripts: { check: 'bun scripts/shared-checks.ts' } })
	);
	writeFileSync(
		join(repo, 'scripts/shared-checks.ts'),
		fault ? orphanScript(runs, release, fault) : checkScript(runs, release)
	);
	git(repo, 'add', '.');
	git(repo, 'commit', '-qm', 'base');
	const base = git(repo, 'rev-parse', 'HEAD');
	writeFileSync(join(repo, 'README.md'), 'feature\n');
	git(repo, 'add', '.');
	git(repo, 'commit', '-qm', 'feature');
	const head = git(repo, 'rev-parse', 'HEAD');
	const tree = git(repo, 'rev-parse', 'HEAD^{tree}');
	git(repo, 'push', '-q', 'origin', 'main');
	git(repo, 'remote', 'set-url', 'origin', 'https://github.com/dafuga/harness.git');
	writeFakes({ folder, bin, release, base, head, tree }, alwaysDrop);
	return { folder, repo, bin, runs, base, head, tree };
}

function orphanScript(runs: string, release: string, fault: string) {
	return `
		import { appendFileSync, existsSync, readFileSync } from 'node:fs';
		import { runSharedChecks } from ${JSON.stringify(resolve('scripts/shared-checks.ts'))};
		import { CheckQueue } from ${JSON.stringify(resolve('scripts/shared-checks/checkQueue.ts'))};
		const home = ${JSON.stringify(runs + '.queue')};
		const queue = new CheckQueue(home);
		const fault = ${JSON.stringify(fault)};
		const prior = queue.pending()[0];
		const watch = process.argv.indexOf('--watch');
		appendFileSync(${JSON.stringify(runs)}, !prior ? 'run\\n' :
			watch > 0 && process.argv[watch + 1] === prior.id ? 'watch\\n' : 'duplicate\\n');
		if (prior && fault === 'cancel') queue.cancel(prior.repo, prior.id);
		const housekeeping = () => async () => {
			while (!existsSync(${JSON.stringify(release)})) await Bun.sleep(50);
			if (!prior || fault === 'repeat') return 'orphaned';
			const result = JSON.parse(readFileSync(${JSON.stringify(release)}, 'utf8'));
			if (fault === 'fail') result.status = 'failed';
			queue.finish(new Map([[prior.id, result]]), [prior]);
		};
		process.exitCode = await runSharedChecks({home, housekeeping});
		queue.close();
	`;
}

function checkScript(runs: string, release: string) {
	return [
		"import { appendFileSync, existsSync, readFileSync } from 'node:fs';",
		`appendFileSync(${JSON.stringify(runs)}, 'run\\n');`,
		`while (!existsSync(${JSON.stringify(release)})) await Bun.sleep(50);`,
		`console.log(readFileSync(${JSON.stringify(release)}, 'utf8'));`
	].join('\n');
}

function writeFakes(
	fx: Record<'folder' | 'bin' | 'release' | 'base' | 'head' | 'tree', string>,
	alwaysDrop: boolean
) {
	const common = { schemaVersion: 1, mode: 'focused', base: fx.base, tree: fx.tree };
	const identity = { commit: fx.head, testedCommit: fx.head };
	const passed = JSON.stringify({
		...common,
		...identity,
		status: 'passed',
		checks: [{ id: 'u' }]
	});
	const blocked = JSON.stringify({ status: 'blocked', schemaVersion: 1, requiredHost: 'mb2' });
	const realBun = execFileSync('/bin/sh', ['-c', 'command -v bun'], { encoding: 'utf8' }).trim();
	const bun = [
		'#!/bin/sh',
		'if [ "$1" = install ]; then exit 0; fi',
		`case "$PWD" in *harness-land-check*) exec '${realBun}' "$@";; esac`,
		`if [ "$1" = -e ]; then exec '${realBun}' "$@"; fi`,
		`printf '%s\\n' '${blocked}'; exit 1`
	];
	const ssh = [
		'#!/bin/bash',
		'for last in "$@"; do :; done',
		`export HOME='${fx.folder}/home' TMPDIR='${fx.folder}/tmp' PATH='${fx.bin}':"$PATH"`,
		`export GIT_CONFIG_COUNT=1 GIT_CONFIG_KEY_0='url.${fx.folder}/origin.git.insteadOf'`,
		'export GIT_CONFIG_VALUE_0=https://github.com/dafuga/harness.git',
		`if [ -e '${fx.folder}/dropped' ]; then`,
		alwaysDrop ? 'echo "client_loop: Broken pipe" >&2; exit 255' : ':',
		`  printf '%s' '${passed}' > '${fx.release}'`,
		'  exec /bin/bash -c "$last"',
		'fi',
		`touch '${fx.folder}/dropped'`,
		'/bin/bash -c "$last" >/dev/null 2>&1 <<<"" &',
		`for i in $(seq 1 200); do [ -s '${fx.folder}/runs.log' ] && break; sleep 0.05; done`,
		'kill -KILL $!',
		'echo "client_loop: send disconnect: Broken pipe" >&2',
		'exit 255'
	];
	for (const [name, lines] of Object.entries({ bun, ssh })) {
		writeFileSync(join(fx.bin, name), lines.join('\n'));
		chmodSync(join(fx.bin, name), 0o755);
	}
}

async function withFixture(fx: ReturnType<typeof droppingFixture>, run: () => Promise<void>) {
	const previous = { path: process.env.PATH, run: process.env.TRACKER_RUN_ID };
	process.env.PATH = `${fx.bin}:${previous.path}`;
	delete process.env.TRACKER_RUN_ID;
	try {
		await run();
	} finally {
		process.env.PATH = previous.path;
		if (previous.run !== undefined) process.env.TRACKER_RUN_ID = previous.run;
		writeFileSync(join(fx.folder, 'release'), '{}');
		await new Promise((resolve) => setTimeout(resolve, 2000));
		rmSync(fx.folder, { recursive: true, force: true });
	}
}

function land(fx: ReturnType<typeof droppingFixture>) {
	const landing = trackerLandingGit(fx.repo, new AbortController().signal, {
		reconnectDelayMs: 50,
		maxReconnects: 3
	});
	return landing.check('eeapm1', fx.head, fx.base);
}

test('a dropped SSH connection reattaches to the running remote check and keeps its result', () => {
	const fx = droppingFixture();
	return withFixture(fx, async () => {
		await expect(land(fx)).resolves.toMatchObject({ mode: 'focused', tree: fx.tree });
		expect(readFileSync(fx.runs, 'utf8')).toBe('run\n');
		expect(existsSync(join(fx.folder, 'dropped'))).toBe(true);
	});
}, 60_000);

test('a connection that stays down reports a still-running check, not a failed one', () => {
	const fx = droppingFixture(true);
	return withFixture(fx, async () => {
		await expect(land(fx)).rejects.toThrow(/Lost the connection to mb2.*still be running/);
		expect(readFileSync(fx.runs, 'utf8')).toBe('run\n');
	});
}, 60_000);

test.each(['resume', 'repeat', 'cancel', 'fail'])(
	'a dropped SSH watcher handles caller loss with a pending exact request (%s)',
	(fault) => {
		const fx = droppingFixture(false, fault);
		return withFixture(fx, async () => {
			if (fault === 'resume')
				await expect(land(fx)).resolves.toMatchObject({ mode: 'focused', tree: fx.tree });
			else await expect(land(fx)).rejects.toThrow(/Landing command failed/);
			expect(readFileSync(fx.runs, 'utf8')).toBe('run\nwatch\n');
		});
	},
	30_000
);
