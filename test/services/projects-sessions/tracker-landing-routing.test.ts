import { execFileSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { trackerLandingGit } from '../../../src/commands/projects-sessions/tracker-command/trackerLandingGit';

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
