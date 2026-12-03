import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { landBuiltParts } from '../../../src/commands/development-tooling/build-command/landBuiltParts';

let root: string;
const git = (...args: string[]) =>
	execFileSync('git', args, { cwd: root, encoding: 'utf8' }).trim();

/** A worker checkpoint: one commit on HEAD that changes these files, as a detached task worktree leaves it. */
function checkpoint(files: Record<string, string>) {
	const head = git('rev-parse', 'HEAD');
	for (const [path, text] of Object.entries(files)) writeFileSync(join(root, path), text);
	git('add', '--', ...Object.keys(files));
	const commit = git('commit-tree', git('write-tree'), '-p', head, '-m', 'chore: preserve work');
	git('reset', '--hard', '-q', head);
	return commit;
}

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), 'harness-build-land-'));
	git('init', '-q');
	git('config', 'user.name', 'Test');
	git('config', 'user.email', 'test@example.invalid');
	for (const name of ['Pill.svelte', 'Row.svelte', 'other.txt'])
		writeFileSync(join(root, name), `<h1>${name}</h1>\n`);
	git('add', '.');
	git('commit', '-q', '-m', 'chore: register targets');
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe('landing built parts', () => {
	test('a wave lands as one commit holding only each part’s own files', async () => {
		const before = git('rev-parse', 'HEAD');
		const pill = checkpoint({ 'Pill.svelte': '<span>Pill</span>\n', 'pill.test.ts': 'pill\n' });
		const row = checkpoint({ 'Row.svelte': '<li>Row</li>\n', 'other.txt': 'stray\n' });
		const landed = await landBuiltParts(root, [
			{ component: 'Pill', checkpoint: pill, files: ['Pill.svelte', 'pill.test.ts'] },
			{ component: 'Row', checkpoint: row, files: ['Row.svelte', 'row.test.ts'] }
		]);
		expect(landed).toBe(git('rev-parse', 'HEAD'));
		expect(git('rev-parse', 'HEAD~1')).toBe(before);
		expect(git('log', '-1', '--format=%s')).toBe('feat: land 2 built parts');
		expect(git('diff', '--name-only', before, landed).split('\n')).toEqual([
			'Pill.svelte',
			'Row.svelte',
			'pill.test.ts'
		]);
		expect(readFileSync(join(root, 'Row.svelte'), 'utf8')).toBe('<li>Row</li>\n');
		expect(git('status', '--porcelain')).toBe('');
	});

	test('landing the same checkpoint again adds no commit', async () => {
		const pill = checkpoint({ 'Pill.svelte': '<span>Pill</span>\n' });
		const part = { component: 'Pill', checkpoint: pill, files: ['Pill.svelte'] };
		const first = await landBuiltParts(root, [part]);
		expect(git('log', '-1', '--format=%s')).toBe('feat: land the built Pill');
		expect(await landBuiltParts(root, [part])).toBe(first);
		expect(git('rev-list', '--count', 'HEAD')).toBe('2');
	});
});
