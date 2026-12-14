import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { trackerLandingGit } from '../../../src/commands/projects-sessions/tracker-command/trackerLandingGit';

function git(cwd: string, ...args: string[]) {
	return execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
}

test('landing refuses a repo without scripts/shared-checks.ts with a clear message', async () => {
	const repo = mkdtempSync(join(tmpdir(), 'harness-land-no-shared-'));
	try {
		git(repo, 'init', '-q', '-b', 'main');
		git(repo, 'config', 'user.name', 'Test');
		git(repo, 'config', 'user.email', 'test@example.invalid');
		writeFileSync(join(repo, 'package.json'), JSON.stringify({ scripts: { check: 'vitest' } }));
		git(repo, 'add', '.');
		git(repo, 'commit', '-qm', 'base');
		const base = git(repo, 'rev-parse', 'HEAD');
		writeFileSync(join(repo, 'a.txt'), 'x\n');
		git(repo, 'add', '.');
		git(repo, 'commit', '-qm', 'feature');
		const head = git(repo, 'rev-parse', 'HEAD');
		const landing = trackerLandingGit(repo, new AbortController().signal);
		const error = await landing.check('abc123', head, base).catch((e: unknown) => e as Error);
		expect(String((error as Error).message)).toContain('shared checks');
		expect(String((error as Error).message)).toContain('--match-head-commit');
		expect(String((error as Error).message)).not.toContain('git cat-file');
	} finally {
		rmSync(repo, { recursive: true, force: true });
	}
});
