import { execFileSync } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { trackerLandingGit } from '../../../src/commands/projects-sessions/tracker-command/trackerLandingGit';

function git(cwd: string, ...args: string[]) {
	return execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
}

function makeRepo(checkScript: string | undefined, includeUnitEngine: boolean) {
	const folder = mkdtempSync(join(tmpdir(), 'harness-land-no-shared-'));
	const repo = join(folder, 'repo');
	mkdirSync(repo, { recursive: true });
	git(repo, 'init', '-q', '-b', 'main');
	git(repo, 'config', 'user.name', 'Test');
	git(repo, 'config', 'user.email', 'test@example.invalid');
	const scripts = checkScript === undefined ? {} : { check: checkScript };
	writeFileSync(join(repo, 'package.json'), JSON.stringify({ scripts }));
	if (includeUnitEngine) {
		mkdirSync(join(repo, 'scripts/shared-checks'), { recursive: true });
		writeFileSync(join(repo, 'scripts/shared-checks/checkUnitRun.ts'), '// stub\n');
	}
	git(repo, 'add', '.');
	git(repo, 'commit', '-qm', 'base');
	const base = git(repo, 'rev-parse', 'HEAD');
	writeFileSync(join(repo, 'a.txt'), 'x\n');
	git(repo, 'add', '.');
	git(repo, 'commit', '-qm', 'feature');
	const head = git(repo, 'rev-parse', 'HEAD');
	const tree = git(repo, 'rev-parse', `${head}^{tree}`);
	return { folder, repo, base, head, tree };
}

test('landing refuses a repo without the unit engine with a clear message', async () => {
	const fx = makeRepo('vitest', false);
	try {
		const landing = trackerLandingGit(fx.repo, new AbortController().signal);
		const error = await landing.check('abc123', fx.head, fx.base).catch((e: unknown) => e as Error);
		const message = String((error as Error).message);
		expect(message).toContain(fx.head);
		expect(message).toContain('scripts/shared-checks/checkUnitRun.ts');
		expect(message).toContain('harness test units');
		expect(message).toContain(`--match-head-commit ${fx.head}`);
		expect(message).toContain('Chief of Staff');
		expect(message).not.toContain('git cat-file');
		expect(message).not.toContain('tzd4cw');
	} finally {
		rmSync(fx.folder, { recursive: true, force: true });
	}
});

test('landing refuses mismatched or missing package.json check script with candidate and owner', async () => {
	for (const script of ['vitest', undefined]) {
		const fx = makeRepo(script, true);
		try {
			const landing = trackerLandingGit(fx.repo, new AbortController().signal);
			const error = await landing
				.check('abc123', fx.head, fx.base)
				.catch((e: unknown) => e as Error);
			const message = String((error as Error).message);
			expect(message).toContain(fx.head);
			expect(message).toContain('bun src/cli/index.ts test units');
			expect(message).toContain(script ? `"${script}"` : 'missing');
			expect(message).toContain('Chief of Staff');
			expect(message).not.toContain('tzd4cw');
		} finally {
			rmSync(fx.folder, { recursive: true, force: true });
		}
	}
});

test('eligible candidate with unit engine and check script reaches the focused unit runner', async () => {
	const fx = makeRepo('bun src/cli/index.ts test units', true);
	const bin = join(fx.folder, 'bin');
	mkdirSync(bin, { recursive: true });
	const receipt = JSON.stringify({
		head: fx.head,
		tree: fx.tree,
		passed: true,
		trial: false,
		cached: 0,
		total: 1,
		rows: [{ id: 'unit-a', elapsedMs: 4 }]
	});
	const bunShim = join(bin, 'bun');
	writeFileSync(bunShim, `#!/bin/sh\nprintf '%s\\n' '${receipt}'\n`, 'utf8');
	chmodSync(bunShim, 0o755);
	const previousPath = process.env.PATH ?? '';
	process.env.PATH = `${bin}:${previousPath}`;
	try {
		const landing = trackerLandingGit(fx.repo, new AbortController().signal);
		await expect(landing.check('abc123', fx.head, fx.base)).resolves.toEqual({
			tree: fx.tree,
			checkCount: 1,
			mode: 'focused'
		});
	} finally {
		process.env.PATH = previousPath;
		rmSync(fx.folder, { recursive: true, force: true });
	}
});
