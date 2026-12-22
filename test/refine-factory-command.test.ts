import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import {
	buildExistingPage,
	refinesExistingPage
} from '../src/commands/development-tooling/factory-command/UIRefineFactory/refineExisting';

let root = '';
const git = (...args: string[]) =>
	execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: 'pipe' }).trim();
const done = {
	cases: [],
	changedParts: [],
	status: 'landed' as const,
	reason: 'every part passed',
	bestCommit: null,
	rounds: 1,
	costUsd: 0.1,
	elapsedMs: 5
};

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), 'refine-command-'));
	git('init', '-q', '-b', 'main');
	git('config', 'user.email', 'test@example.com');
	git('config', 'user.name', 'Test');
	writeFileSync(join(root, 'page.svelte'), '<main></main>\n');
	git('add', '.');
	git('commit', '-q', '-m', 'chore: start');
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

test('a page with pictures is refined; a new page or another kind of build is not', () => {
	const here = process.cwd();
	expect(refinesExistingPage(here, 'TasksPage', { item: 'a1' })).toBe(true);
	expect(refinesExistingPage(here, 'NoSuchPage', { item: 'a1' })).toBe(false);
	expect(refinesExistingPage(here, 'NoSuchPage', { mode: 'refine' })).toBe(true);
	for (const other of [{ mock: true }, { inputs: 'pin.json' }, { from: 'a1' }, { plan: true }])
		expect(refinesExistingPage(here, 'TasksPage', other)).toBe(false);
});

test("works on the item's own branch and passes the limits on", async () => {
	const run = vi.fn().mockResolvedValue(done);
	const options = {
		item: 'a1',
		parts: ['DemoPage'],
		budgetUsd: '3',
		designMatchMaxRounds: '4',
		input: ['minutes=8', 'base=hub-finish-batch']
	};
	const result = await buildExistingPage(root, 'DemoPage', options, run);
	expect(git('branch', '--show-current')).toBe('build/a1');
	expect(run).toHaveBeenCalledExactlyOnceWith({
		page: 'DemoPage',
		parts: ['DemoPage'],
		waves: [['DemoPage']],
		item: 'a1',
		worktree: root,
		commit: git('rev-parse', 'HEAD'),
		baseBranch: 'hub-finish-batch',
		maxRounds: 4,
		maxUsd: 3,
		maxMinutes: 8
	});
	expect(result).toMatchObject({ ...done, page: 'DemoPage', item: 'a1' });
	await buildExistingPage(root, 'DemoPage', options, run);
	expect(run).toHaveBeenCalledTimes(2);
});

test('stops before any model call or branch when the request cannot be run safely', async () => {
	const run = vi.fn();
	const build = (options: object) =>
		buildExistingPage(root, 'DemoPage', { item: 'a1', parts: ['DemoPage'], ...options }, run);
	await expect(build({ item: undefined })).rejects.toThrow(/--item/);
	await expect(build({ budgetUsd: 'lots' })).rejects.toThrow(/--budget-usd/);
	expect(git('branch', '--list', 'build/*')).toBe('');
	git('branch', 'build/a1');
	await expect(build({})).rejects.toThrow(/exists already/);
	writeFileSync(join(root, 'page.svelte'), '<main>changed</main>\n');
	await expect(build({ item: 'b2' })).rejects.toThrow(/Commit your changes/);
	expect(git('branch', '--show-current')).toBe('main');
	expect(run).not.toHaveBeenCalled();
});

test('a run that could not finish ends as an error, a review does not', async () => {
	const before = process.exitCode;
	const run = (status: 'review' | 'stopped') =>
		vi.fn(() => Promise.resolve({ ...done, status, reason: 'x' }));
	const build = (status: 'review' | 'stopped', item: string) =>
		buildExistingPage(root, 'DemoPage', { item, parts: ['DemoPage'] }, run(status));
	try {
		await build('review', 'c1');
		expect(process.exitCode).toBe(before);
		await build('stopped', 'c2');
		expect(process.exitCode).toBe(1);
	} finally {
		process.exitCode = before;
	}
});
