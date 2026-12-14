import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import {
	remoteCancelInvocation,
	remoteCheckInvocation
} from '../../../src/commands/projects-sessions/tracker-command/trackerLandingRemoteCheck';

function git(cwd: string, ...args: string[]) {
	return execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
}

function cleanupFixture() {
	const folder = mkdtempSync(join(tmpdir(), 'harness-land-remote-cleanup-'));
	const home = join(folder, 'home');
	const tmp = join(folder, 'tmp');
	const origin = join(folder, 'origin.git');
	const repo = join(home, 'projects', 'harness');
	const pidFile = join(folder, 'pids.txt');
	for (const dir of [tmp, origin, join(repo, 'scripts')]) mkdirSync(dir, { recursive: true });
	git(origin, 'init', '-q', '--bare');
	git(repo, 'init', '-q', '-b', 'main');
	git(repo, 'config', 'user.name', 'Test');
	git(repo, 'config', 'user.email', 'test@example.invalid');
	git(repo, 'remote', 'add', 'origin', origin);
	writeFileSync(
		join(repo, 'package.json'),
		JSON.stringify({
			name: 'fixture-harness',
			private: true,
			scripts: { check: 'bun scripts/shared-checks.ts' }
		})
	);
	writeFileSync(
		join(repo, 'scripts/shared-checks.ts'),
		[
			"import { spawn } from 'node:child_process';",
			"import { appendFileSync } from 'node:fs';",
			"const nested = spawn('/bin/sh', ['-c', 'sleep 30'], { stdio: 'ignore' });",
			`appendFileSync(${JSON.stringify(pidFile)}, \`\${process.pid}\\n\${nested.pid}\\n\`);`,
			'setInterval(() => {}, 1000);'
		].join('\n')
	);
	git(repo, 'add', '.');
	git(repo, 'commit', '-qm', 'hang-with-nested-child');
	const head = git(repo, 'rev-parse', 'HEAD');
	const tree = git(repo, 'rev-parse', `${head}^{tree}`);
	git(repo, 'push', '-q', 'origin', 'main');
	const env = { ...process.env, HOME: home, TMPDIR: tmp };
	return { folder, home, tmp, env, pidFile, head, tree, started: () => readPids(pidFile) };
}

function readPids(pidFile: string): number[] {
	try {
		return readFileSync(pidFile, 'utf8')
			.trim()
			.split('\n')
			.map(Number)
			.filter((n) => n > 0);
	} catch {
		return [];
	}
}

async function waitForPids(pidFile: string, count: number, timeoutMs = 10_000): Promise<number[]> {
	const deadline = Date.now() + timeoutMs;
	while (Date.now() < deadline) {
		const pids = readPids(pidFile);
		if (pids.length >= count) return pids;
		await sleep(50);
	}
	return [];
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function isAlive(pid: number): boolean {
	try {
		process.kill(pid, 0);
		return true;
	} catch {
		return false;
	}
}

async function startCheck(
	fx: ReturnType<typeof cleanupFixture>,
	extra: { abandonSeconds?: number } = {}
) {
	const target = { id: 'rrv49p', head: fx.head, tree: fx.tree, repoName: 'harness', session: 's1' };
	const remote = remoteCheckInvocation('harbor-mbp-2', { ...target, ...extra });
	const child = spawn('/bin/sh', ['-c', remote.args.at(-1)!], {
		env: fx.env,
		stdio: ['pipe', 'ignore', 'ignore']
	});
	const exited = new Promise<void>((resolve) => child.once('exit', () => resolve()));
	const pids = await waitForPids(fx.pidFile, 2);
	expect(pids.length).toBeGreaterThanOrEqual(2);
	child.stdin.end();
	await exited;
	return { target, pids };
}

function cancel(
	fx: ReturnType<typeof cleanupFixture>,
	target: Parameters<typeof remoteCancelInvocation>[1]
) {
	const remote = remoteCancelInvocation('harbor-mbp-2', target);
	execFileSync('/bin/sh', ['-c', remote.args.at(-1)!], { env: fx.env });
}

async function stopped(pids: number[], timeoutMs: number) {
	const deadline = Date.now() + timeoutMs;
	while (pids.some(isAlive) && Date.now() < deadline) await sleep(50);
	return pids.filter(isAlive);
}

async function withFixture(run: (fx: ReturnType<typeof cleanupFixture>) => Promise<void>) {
	const fx = cleanupFixture();
	const previousRunId = process.env.TRACKER_RUN_ID;
	delete process.env.TRACKER_RUN_ID;
	try {
		await run(fx);
	} finally {
		for (const pid of fx.started()) if (isAlive(pid)) process.kill(pid, 'SIGKILL');
		if (previousRunId !== undefined) process.env.TRACKER_RUN_ID = previousRunId;
		await sleep(200);
		rmSync(fx.folder, { recursive: true, force: true });
	}
}

test(
	'a remote check survives a lost connection and stops only on its own cancel',
	() =>
		withFixture(async (fx) => {
			const sibling = join(fx.home, '.cache', 'harness', 'land-checks', 'other-check');
			mkdirSync(sibling, { recursive: true });
			writeFileSync(join(sibling, 'out'), 'keep');
			writeFileSync(join(fx.tmp, 'sibling'), 'keep');
			const { target, pids } = await startCheck(fx);
			cancel(fx, { ...target, session: 'someone-else' });
			expect(await stopped(pids, 2000)).toEqual(pids);
			cancel(fx, target);
			expect(await stopped(pids, 8000)).toEqual([]);
			await sleep(500);
			expect(readdirSync(fx.tmp)).toEqual(['sibling']);
			expect(readFileSync(join(sibling, 'out'), 'utf8')).toBe('keep');
		}),
	30_000
);

test(
	'a remote check nobody reconnects to is stopped after the abandonment window',
	() =>
		withFixture(async (fx) => {
			const { pids } = await startCheck(fx, { abandonSeconds: 2 });
			expect(await stopped(pids, 12_000)).toEqual([]);
			await sleep(500);
			expect(readdirSync(fx.tmp)).toEqual([]);
		}),
	30_000
);
