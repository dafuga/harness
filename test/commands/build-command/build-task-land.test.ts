import { execFileSync } from 'node:child_process';
import { readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test } from 'vitest';
import { createTempDirectory } from '../../support/temporary';
import {
	indexBuiltUnits,
	landBuiltParts
} from '../../../src/commands/development-tooling/build-command/landBuiltParts';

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

beforeEach(async () => {
	root = await createTempDirectory('harness-build-land-');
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

describe('indexing landed units', () => {
	/** A registry whose fresh index holds one unit a file, written as `<id>.json`. */
	const registry = (async () => ({
		fresh: {
			manifests: ['Pill.svelte', 'Row.svelte', 'other.txt'].map((file) => ({
				id: file.split('.')[0],
				owns: { source: [file] }
			}))
		},
		repository: {
			write: async (units: { id: string }[]) =>
				units.map(({ id }) => {
					writeFileSync(join(root, `${id}.json`), `{"id":"${id}","dependencies":["Pill"]}\n`);
					return `${id}.json`;
				})
		}
	})) as unknown as Parameters<typeof indexBuiltUnits>[2];

	test('only the units that own a landed file are written, in one commit; again adds none', async () => {
		const before = git('rev-parse', 'HEAD');
		const head = await indexBuiltUnits(
			root,
			['Pill.svelte', 'Row.svelte', 'row.test.ts'],
			registry
		);
		expect(head).toBe(git('rev-parse', 'HEAD'));
		expect(git('log', '-1', '--format=%s')).toBe('chore: index 2 built units');
		expect(git('diff', '--name-only', before, head).split('\n')).toEqual(['Pill.json', 'Row.json']);
		expect(await indexBuiltUnits(root, ['Pill.svelte', 'Row.svelte'], registry)).toBe(head);
		expect(await indexBuiltUnits(root, ['row.test.ts'], registry)).toBe(head);
		expect(git('status', '--porcelain')).toBe('');
	});
});
