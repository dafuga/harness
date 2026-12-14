import { execFileSync } from 'node:child_process';
import {
	chmodSync,
	mkdirSync,
	mkdtempSync,
	readdirSync,
	readFileSync,
	rmSync,
	writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { trackerLandingGit } from '../../../src/commands/projects-sessions/tracker-command/trackerLandingGit';
import {
	remoteCheckInvocation,
	verifyCheckReceipt
} from '../../../src/commands/projects-sessions/tracker-command/trackerLandingRemoteCheck';

function git(cwd: string, ...args: string[]) {
	return execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
}

function writeExecutable(path: string, body: string) {
	writeFileSync(path, body, 'utf8');
	chmodSync(path, 0o755);
}

function routingFixture(sshReceipt: (base: string, head: string, tree: string) => unknown) {
	const folder = mkdtempSync(join(tmpdir(), 'harness-land-e2e-route-'));
	const repo = join(folder, 'repo');
	const bin = join(folder, 'bin');
	const sshLog = join(folder, 'ssh.log');
	mkdirSync(repo, { recursive: true });
	mkdirSync(bin, { recursive: true });
	git(repo, 'init', '-q', '-b', 'main');
	git(repo, 'config', 'user.name', 'Test');
	git(repo, 'config', 'user.email', 'test@example.invalid');
	git(repo, 'remote', 'add', 'origin', 'https://github.com/dafuga/harness.git');
	writeFileSync(
		join(repo, 'package.json'),
		JSON.stringify({ scripts: { check: 'bun scripts/shared-checks.ts' } })
	);
	mkdirSync(join(repo, 'scripts'), { recursive: true });
	writeFileSync(join(repo, 'scripts/shared-checks.ts'), '// stub\n');
	git(repo, 'add', '.');
	git(repo, 'commit', '-qm', 'base');
	const base = git(repo, 'rev-parse', 'HEAD');
	writeFileSync(join(repo, 'README.md'), 'feature change\n');
	git(repo, 'add', '.');
	git(repo, 'commit', '-qm', 'feature');
	const head = git(repo, 'rev-parse', 'HEAD');
	const tree = git(repo, 'rev-parse', `${head}^{tree}`);
	const blocked = JSON.stringify({
		schemaVersion: 1,
		status: 'blocked',
		mode: 'focused',
		base,
		testedCommit: head,
		tree,
		checks: [],
		detail:
			'This batch needs automated E2E or a full check. Submit the exact candidates on harbor-mbp-2.',
		elapsedMs: 1715,
		batch: [head],
		commit: head
	});
	writeExecutable(join(bin, 'bun'), `#!/bin/sh\nprintf '%s\\n' '${blocked}'\nexit 1\n`);
	const passed = JSON.stringify(sshReceipt(base, head, tree));
	writeExecutable(
		join(bin, 'ssh'),
		`#!/bin/sh\nprintf '%s\\n' "$*" > '${sshLog}'\nprintf '%s\\n' '${passed}'\n`
	);
	return { folder, repo, bin, sshLog, base, head, tree };
}

test('trackerLandingGit routes E2E-blocked focused checks to harbor-mbp-2 automatically', async () => {
	const fx = routingFixture((base, head, tree) => ({
		schemaVersion: 1,
		status: 'passed',
		mode: 'focused',
		checks: [{ id: 'test/e2e.spec.ts' }],
		base,
		commit: head,
		testedCommit: head,
		tree
	}));
	const previousPath = process.env.PATH ?? '';
	const previousRunId = process.env.TRACKER_RUN_ID;
	process.env.PATH = `${fx.bin}:${previousPath}`;
	delete process.env.TRACKER_RUN_ID;
	try {
		const landing = trackerLandingGit(fx.repo, new AbortController().signal);
		await expect(landing.check('dx5w8d', fx.head, fx.base)).resolves.toBeDefined();
		const sshInvocation = readFileSync(fx.sshLog, 'utf8');
		expect(sshInvocation).toContain('BatchMode=yes');
		expect(sshInvocation).toContain('harbor-mbp-2');
		expect(sshInvocation).toContain(fx.head);
		expect(sshInvocation).toContain('dx5w8d');
	} finally {
		process.env.PATH = previousPath;
		if (previousRunId !== undefined) process.env.TRACKER_RUN_ID = previousRunId;
		rmSync(fx.folder, { recursive: true, force: true });
	}
});

test('trackerLandingGit rejects routed remote receipt when tree or base does not match', async () => {
	const fx = routingFixture((base, head) => ({
		schemaVersion: 1,
		status: 'passed',
		mode: 'focused',
		checks: [{ id: 'test/e2e.spec.ts' }],
		base,
		commit: head,
		testedCommit: head,
		tree: 'f'.repeat(40)
	}));
	const previousPath = process.env.PATH ?? '';
	const previousRunId = process.env.TRACKER_RUN_ID;
	process.env.PATH = `${fx.bin}:${previousPath}`;
	delete process.env.TRACKER_RUN_ID;
	try {
		const landing = trackerLandingGit(fx.repo, new AbortController().signal);
		await expect(landing.check('dx5w8d', fx.head, fx.base)).rejects.toThrow(
			/Shared check did not verify the exact landing tree/
		);
	} finally {
		process.env.PATH = previousPath;
		if (previousRunId !== undefined) process.env.TRACKER_RUN_ID = previousRunId;
		rmSync(fx.folder, { recursive: true, force: true });
	}
});

test('direct TestFactory evidence must be complete and match the Git candidate', async () => {
	const fx = routingFixture(() => ({}));
	const previousPath = process.env.PATH ?? '';
	process.env.PATH = `${fx.bin}:${previousPath}`;
	try {
		const landing = trackerLandingGit(fx.repo, new AbortController().signal);
		const revision = { base: fx.base, head: fx.head, tree: fx.tree };
		const result = { factory: 'DesignFactory', mode: 'mock', passed: true, paidCalls: 0 };
		const receipt = { revision, passed: true, results: [result] };
		for (const response of [
			{ ...receipt, results: [] },
			{ ...receipt, results: [{ ...result, passed: false }] },
			{ ...receipt, results: [{ ...result, paidCalls: 1 }] },
			{ ...receipt, revision: { ...revision, tree: 'f'.repeat(40) } },
			{ ...receipt, revision: { ...revision, head: fx.base } },
			{ ...receipt, revision: { ...revision, base: fx.head } }
		]) {
			writeExecutable(
				join(fx.bin, 'bun'),
				`#!/bin/sh\nprintf '%s\n' '${JSON.stringify(response)}'\n`
			);
			await expect(landing.checkFactories(fx.base, fx.head)).rejects.toThrow(/TestFactory receipt/);
		}
		writeExecutable(join(fx.bin, 'bun'), `#!/bin/sh\nprintf '%s\n' '${JSON.stringify(receipt)}'\n`);
		await expect(landing.checkFactories(fx.base, fx.head)).resolves.toEqual([
			'test-factory:DesignFactory:mock'
		]);
	} finally {
		process.env.PATH = previousPath;
		rmSync(fx.folder, { recursive: true, force: true });
	}
});

function remoteWorktreeFixture() {
	const folder = mkdtempSync(join(tmpdir(), 'harness-land-remote-deps-'));
	const depDir = join(folder, 'local-dep');
	const home = join(folder, 'home');
	const tmp = join(folder, 'tmp');
	const origin = join(folder, 'origin.git');
	const repo = join(home, 'projects', 'harness');
	for (const dir of [depDir, tmp, origin, join(repo, 'scripts')])
		mkdirSync(dir, { recursive: true });
	writeFileSync(
		join(depDir, 'package.json'),
		JSON.stringify({ name: 'test-check-dep', version: '1.0.0', main: 'index.cjs' })
	);
	writeFileSync(join(depDir, 'index.cjs'), "module.exports = { marker: 'ok' };\n");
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
			scripts: { check: 'bun scripts/shared-checks.ts' },
			dependencies: { 'test-check-dep': `file:${depDir}` }
		})
	);
	execFileSync('bun', ['install'], { cwd: repo, stdio: 'ignore' });
	writeFileSync(join(repo, 'scripts/shared-checks.ts'), '// base\n');
	git(repo, 'add', 'package.json', 'bun.lock', 'scripts/shared-checks.ts');
	git(repo, 'commit', '-qm', 'base');
	const base = git(repo, 'rev-parse', 'HEAD');
	writeFileSync(
		join(repo, 'scripts/shared-checks.ts'),
		[
			"import { execFileSync } from 'node:child_process';",
			"execFileSync('node', ['-e', \"if (require('test-check-dep').marker !== 'ok') process.exit(2)\"], { stdio: 'inherit' });",
			"const head = process.argv[process.argv.indexOf('--commit') + 1];",
			"const tree = execFileSync('git', ['rev-parse', head + '^{tree}'], { encoding: 'utf8' }).trim();",
			`console.log(JSON.stringify({ schemaVersion: 1, status: 'passed', mode: 'focused', checks: [{ id: 'test/e2e.spec.ts' }], base: '${base}', commit: head, testedCommit: head, tree }));`
		].join('\n')
	);
	git(repo, 'add', 'scripts/shared-checks.ts');
	git(repo, 'commit', '-qm', 'feature');
	const head = git(repo, 'rev-parse', 'HEAD');
	const tree = git(repo, 'rev-parse', `${head}^{tree}`);
	git(repo, 'push', '-q', 'origin', 'main');
	git(repo, 'reset', '-q', '--hard', base);
	return { folder, home, tmp, base, head, tree };
}

test('remoteCheckInvocation installs lockfile dependencies in detached worktree before running check', () => {
	const fx = remoteWorktreeFixture();
	const previousRunId = process.env.TRACKER_RUN_ID;
	delete process.env.TRACKER_RUN_ID;
	try {
		const remote = remoteCheckInvocation('harbor-mbp-2', {
			id: 'pjs7cg',
			head: fx.head,
			tree: fx.tree,
			repoName: 'harness'
		});
		const script = remote.args.at(-1)!;
		const stdout = execFileSync('/bin/sh', ['-c', script], {
			env: { ...process.env, HOME: fx.home, TMPDIR: fx.tmp },
			encoding: 'utf8'
		});
		expect(verifyCheckReceipt(stdout, fx.head, fx.base, fx.tree)).toMatchObject({
			mode: 'focused',
			tree: fx.tree
		});
		expect(readdirSync(fx.tmp)).toEqual([]);
	} finally {
		if (previousRunId !== undefined) process.env.TRACKER_RUN_ID = previousRunId;
		rmSync(fx.folder, { recursive: true, force: true });
	}
});
