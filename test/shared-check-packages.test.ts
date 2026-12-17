import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { packageChecks } from '../scripts/shared-checks/checkPackages';
import { checkPlan } from '../scripts/shared-checks/checkPlanning';

let repo: string;
let base: string;

function git(...args: string[]): string {
	const result = spawnSync('git', args, { cwd: repo, encoding: 'utf8' });
	if (result.status !== 0) throw new Error(result.stderr);
	return result.stdout.trim();
}

function commit(files: Record<string, string | null>): string {
	for (const [path, content] of Object.entries(files)) {
		const target = join(repo, path);
		if (content === null) rmSync(target);
		else {
			mkdirSync(dirname(target), { recursive: true });
			writeFileSync(target, content);
		}
	}
	git('add', '-A');
	git('commit', '-qm', 'change');
	return git('rev-parse', 'HEAD');
}

function plan(commitId: string) {
	const tree = git('rev-parse', `${commitId}^{tree}`);
	return checkPlan({ repo, base, commit: commitId, tree }, false);
}

beforeEach(() => {
	repo = mkdtempSync(join(tmpdir(), 'harness-check-packages-'));
	git('init', '-q', '-b', 'main');
	git('config', 'user.name', 'Check proof');
	git('config', 'user.email', 'check-proof@example.invalid');
	base = commit({
		'package.json': '{"name":"fixture","type":"module"}',
		'packages/tracker-hub/src/index.ts': 'export const hub = 1;\n',
		'packages/tracker-hub/src/old.ts': 'export const old = 1;\n',
		'packages/unlisted/src/index.ts': 'export const other = 1;\n'
	});
});

afterEach(() => rmSync(repo, { recursive: true, force: true }));

test('a Tracker hub change runs its package check instead of blocking', async () => {
	const result = await plan(
		commit({
			'packages/tracker-hub/src/index.ts': 'export const hub = 2;\n',
			'packages/tracker-hub/src/old.ts': null
		})
	);
	expect(result).toMatchObject({ mode: 'focused', importsChecked: true });
	expect(result.checks).toContainEqual(
		expect.objectContaining({
			id: 'check:tracker-hub',
			command: ['bun', 'run', 'check:tracker-hub']
		})
	);
	expect(result.checks.filter(({ id }) => id.startsWith('static:'))).toEqual([]);
});

test('removing a Tracker hub file alone still runs its package check', async () => {
	const { mode, checks } = await plan(commit({ 'packages/tracker-hub/src/old.ts': null }));
	expect(mode).toBe('focused');
	expect(checks.map(({ id }) => id)).toContain('check:tracker-hub');
});

test('a package without its own check still blocks, also beside a Tracker hub change', async () => {
	const result = await plan(
		commit({
			'packages/tracker-hub/src/index.ts': 'export const hub = 2;\n',
			'packages/unlisted/src/index.ts': 'export const other = 2;\n'
		})
	);
	expect(result.mode).toBe('unknown');
	expect(result.reason).toBe('unclassified-change: file:packages/unlisted/src/index.ts');
});

test('every listed package names existing paths and a real root script', () => {
	const { scripts } = JSON.parse(readFileSync('package.json', 'utf8')) as {
		scripts: Record<string, string>;
	};
	for (const entry of packageChecks) {
		expect(scripts[entry.script]).toContain(entry.root.slice(0, -1));
		for (const path of [entry.root, ...entry.scripts]) expect(existsSync(path), path).toBe(true);
	}
});
