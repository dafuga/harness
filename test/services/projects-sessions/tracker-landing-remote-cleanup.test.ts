import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { remoteCheckInvocation } from '../../../src/commands/projects-sessions/tracker-command/trackerLandingRemoteCheck';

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
	return { folder, home, tmp, pidFile, head, tree };
}

async function waitForPids(pidFile: string, count: number, timeoutMs = 10_000): Promise<number[]> {
	const deadline = Date.now() + timeoutMs;
	while (Date.now() < deadline) {
		try {
			const pids = readFileSync(pidFile, 'utf8')
				.trim()
				.split('\n')
				.map(Number)
				.filter((n) => n > 0);
			if (pids.length >= count) return pids;
		} catch {
			// wait for child to write pid file
		}
		await new Promise((r) => setTimeout(r, 50));
	}
	return [];
}

function isAlive(pid: number): boolean {
	try {
		process.kill(pid, 0);
		return true;
	} catch {
		return false;
	}
}

test('remoteCheckInvocation stops the remote check wrapper and nested child when stdin closes', async () => {
	const fx = cleanupFixture();
	const previousRunId = process.env.TRACKER_RUN_ID;
	delete process.env.TRACKER_RUN_ID;
	try {
		const remote = remoteCheckInvocation('harbor-mbp-2', {
			id: 'rrv49p',
			head: fx.head,
			tree: fx.tree,
			repoName: 'harness'
		});
		const child = spawn('/bin/sh', ['-c', remote.args.at(-1)!], {
			env: { ...process.env, HOME: fx.home, TMPDIR: fx.tmp },
			stdio: ['pipe', 'pipe', 'pipe']
		});
		const exited = new Promise<number | null>((resolve) => child.once('exit', resolve));
		const pids = await waitForPids(fx.pidFile, 2);
		expect(pids.length).toBeGreaterThanOrEqual(2);
		child.stdin.end();
		const exitCode = await Promise.race([
			exited,
			new Promise<'timeout'>((resolve) => setTimeout(() => resolve('timeout'), 3000))
		]);
		if (exitCode === 'timeout') child.kill('SIGKILL');
		expect(exitCode).not.toBe('timeout');
		for (const pid of pids) {
			const alive = isAlive(pid);
			if (alive) {
				try {
					process.kill(pid, 'SIGKILL');
				} catch {
					// already gone
				}
			}
			expect(alive).toBe(false);
		}
		expect(readdirSync(fx.tmp)).toEqual([]);
	} finally {
		if (previousRunId !== undefined) process.env.TRACKER_RUN_ID = previousRunId;
		rmSync(fx.folder, { recursive: true, force: true });
	}
});
