import { execFileSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { trackerLandingGit } from '../../../src/commands/projects-sessions/tracker-command/trackerLandingGit';
import {
	isCheckTimeoutError,
	remoteCheckInvocation,
	runCheckWithResume
} from '../../../src/commands/projects-sessions/tracker-command/trackerLandingRemoteCheck';

function git(cwd: string, ...args: string[]) {
	return execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
}

function writeExecutable(path: string, body: string) {
	writeFileSync(path, body, 'utf8');
	chmodSync(path, 0o755);
}

function timeoutFixture() {
	const folder = mkdtempSync(join(tmpdir(), 'harness-land-timeout-'));
	const repo = join(folder, 'repo');
	const bin = join(folder, 'bin');
	const log = join(folder, 'attempts.log');
	mkdirSync(join(repo, 'scripts'), { recursive: true });
	mkdirSync(bin, { recursive: true });
	git(repo, 'init', '-q', '-b', 'main');
	git(repo, 'config', 'user.name', 'Test');
	git(repo, 'config', 'user.email', 'test@example.invalid');
	git(repo, 'remote', 'add', 'origin', 'https://github.com/dafuga/harness.git');
	writeFileSync(
		join(repo, 'package.json'),
		JSON.stringify({ scripts: { check: 'bun scripts/shared-checks.ts' } })
	);
	writeFileSync(join(repo, 'scripts/shared-checks.ts'), '// stub\n');
	git(repo, 'add', '.');
	git(repo, 'commit', '-qm', 'base');
	const base = git(repo, 'rev-parse', 'HEAD');
	writeFileSync(join(repo, 'README.md'), 'feature\n');
	git(repo, 'add', '.');
	git(repo, 'commit', '-qm', 'feature');
	const head = git(repo, 'rev-parse', 'HEAD');
	const tree = git(repo, 'rev-parse', `${head}^{tree}`);
	const passed = JSON.stringify({
		schemaVersion: 1,
		status: 'passed',
		mode: 'focused',
		checks: [{ id: 'test/unit.test.ts' }],
		base,
		commit: head,
		testedCommit: head,
		tree
	});
	const blocked = JSON.stringify({
		schemaVersion: 1,
		status: 'blocked',
		mode: 'focused',
		base,
		testedCommit: head,
		tree,
		checks: [],
		requiredHost: 'harbor-mbp-2',
		detail: 'Submit the exact candidates on harbor-mbp-2.',
		commit: head
	});
	return { folder, repo, bin, log, base, head, tree, passed, blocked };
}

test('trackerLandingGit resumes local check after timeout instead of failing', async () => {
	const fx = timeoutFixture();
	writeExecutable(
		join(fx.bin, 'bun'),
		[
			'#!/bin/sh',
			`count=$([ -f '${fx.log}' ] && wc -l < '${fx.log}' | tr -d ' ' || echo 0)`,
			`echo "attempt-$((count + 1))" >> '${fx.log}'`,
			'if [ "$count" -eq 0 ]; then sleep 2; exit 1; fi',
			`printf '%s\\n' '${fx.passed}'`
		].join('\n')
	);
	const previousPath = process.env.PATH ?? '';
	process.env.PATH = `${fx.bin}:${previousPath}`;
	try {
		const landing = trackerLandingGit(fx.repo, new AbortController().signal, {
			checkTimeoutMs: 300
		});
		await expect(landing.check('p1ephp', fx.head, fx.base)).resolves.toMatchObject({
			mode: 'focused',
			tree: fx.tree
		});
		expect(readFileSync(fx.log, 'utf8').trim().split('\n')).toEqual(['attempt-1', 'attempt-2']);
	} finally {
		process.env.PATH = previousPath;
		rmSync(fx.folder, { recursive: true, force: true });
	}
});

test('trackerLandingGit does not retry a non-timeout check failure', async () => {
	const fx = timeoutFixture();
	writeExecutable(
		join(fx.bin, 'bun'),
		['#!/bin/sh', `echo "fail" >> '${fx.log}'`, 'exit 1'].join('\n')
	);
	const previousPath = process.env.PATH ?? '';
	process.env.PATH = `${fx.bin}:${previousPath}`;
	try {
		const landing = trackerLandingGit(fx.repo, new AbortController().signal, {
			checkTimeoutMs: 500
		});
		await expect(landing.check('p1ephp', fx.head, fx.base)).rejects.toThrow(
			/Landing command failed: bun run/
		);
		expect(readFileSync(fx.log, 'utf8').trim().split('\n')).toEqual(['fail']);
	} finally {
		process.env.PATH = previousPath;
		rmSync(fx.folder, { recursive: true, force: true });
	}
});

test('trackerLandingGit resumes remote check after timeout and enables SSH keepalive', async () => {
	const fx = timeoutFixture();
	writeExecutable(join(fx.bin, 'bun'), `#!/bin/sh\nprintf '%s\\n' '${fx.blocked}'\nexit 1\n`);
	writeExecutable(
		join(fx.bin, 'ssh'),
		[
			'#!/bin/sh',
			`count=$([ -f '${fx.log}' ] && wc -l < '${fx.log}' | tr -d ' ' || echo 0)`,
			`echo "ssh-$((count + 1))" >> '${fx.log}'`,
			'if [ "$count" -eq 0 ]; then sleep 2; exit 1; fi',
			`printf '%s\\n' '${fx.passed}'`
		].join('\n')
	);
	const previousPath = process.env.PATH ?? '';
	const previousRunId = process.env.TRACKER_RUN_ID;
	process.env.PATH = `${fx.bin}:${previousPath}`;
	delete process.env.TRACKER_RUN_ID;
	try {
		const remote = remoteCheckInvocation('harbor-mbp-2', {
			id: 'p1ephp',
			head: fx.head,
			tree: fx.tree,
			repoName: 'harness'
		});
		expect(remote.args).toContain('ServerAliveInterval=30');
		expect(remote.args).toContain('ServerAliveCountMax=20');
		const landing = trackerLandingGit(fx.repo, new AbortController().signal, {
			checkTimeoutMs: 300
		});
		await expect(landing.check('p1ephp', fx.head, fx.base)).resolves.toMatchObject({
			mode: 'focused',
			tree: fx.tree
		});
		expect(readFileSync(fx.log, 'utf8').trim().split('\n')).toEqual(['ssh-1', 'ssh-2']);
	} finally {
		process.env.PATH = previousPath;
		if (previousRunId !== undefined) process.env.TRACKER_RUN_ID = previousRunId;
		rmSync(fx.folder, { recursive: true, force: true });
	}
});

test('isCheckTimeoutError rejects maxBuffer/abort and runCheckWithResume bounds retries', async () => {
	const active = new AbortController();
	const aborted = new AbortController();
	aborted.abort();
	expect(isCheckTimeoutError({ killed: true }, active.signal)).toBe(true);
	expect(isCheckTimeoutError({ code: 'ETIMEDOUT' }, active.signal)).toBe(true);
	expect(
		isCheckTimeoutError({ killed: true, code: 'ERR_CHILD_PROCESS_STDIO_MAXBUFFER' }, active.signal)
	).toBe(false);
	expect(isCheckTimeoutError({ killed: true }, aborted.signal)).toBe(false);
	let calls = 0;
	const exhausted = await runCheckWithResume(async () => {
		calls++;
		return { ok: false, stdout: '', timedOut: true };
	}, 2);
	expect(exhausted.ok).toBe(false);
	expect(calls).toBe(2);
});
