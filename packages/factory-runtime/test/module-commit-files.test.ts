import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { commitFiles, commitWorkingFiles } from '../src/workflows/factory-line/modules/commitFiles';
import type { CommitGit } from '../src/workflows/factory-line/modules/commitFiles.types';

let root: string;
let parent: string;
const indexes: string[] = [];

const sh = (args: string[], env: Record<string, string> = {}, input?: Buffer) =>
	execFileSync('git', args, {
		cwd: root,
		input,
		encoding: 'utf8',
		env: {
			...process.env,
			GIT_CONFIG_GLOBAL: '/dev/null',
			GIT_AUTHOR_NAME: 'mock',
			GIT_AUTHOR_EMAIL: 'mock@example.test',
			GIT_COMMITTER_NAME: 'mock',
			GIT_COMMITTER_EMAIL: 'mock@example.test',
			...env
		}
	});
const git: CommitGit = (args, { index, input }) => {
	if (index) indexes.push(index);
	return sh(args, index ? { GIT_INDEX_FILE: index } : {}, input);
};
const show = (commit: string, path: string) => sh(['cat-file', 'blob', `${commit}:${path}`]);
const state = () => sh(['for-each-ref']) + sh(['ls-files', '-s']) + sh(['status', '--porcelain']);

beforeEach(() => {
	root = mkdtempSync(join(tmpdir(), 'commit-files-test-'));
	sh(['init', '-q']);
	writeFileSync(join(root, 'kept.txt'), 'kept\n');
	sh(['add', 'kept.txt']);
	sh(['commit', '-qm', 'base']);
	parent = sh(['rev-parse', 'HEAD']).trim();
	indexes.length = 0;
});
afterEach(() => rmSync(root, { recursive: true, force: true }));

describe('commit-files', () => {
	it('commits exact bytes on the parent and touches nothing else', async () => {
		writeFileSync(join(root, 'kept.txt'), 'unstaged edit\n');
		const before = state();
		const files = [
			{ path: 'a/one.txt', bytes: 'one\r\n' },
			{ path: '-two words, more.txt', bytes: Buffer.from('two') }
		];
		const { commit, tree } = await commitFiles(git, { parent, files, message: 'feat: mock' });
		expect(show(commit, 'a/one.txt')).toBe('one\r\n');
		expect(show(commit, '-two words, more.txt')).toBe('two');
		expect(show(commit, 'kept.txt')).toBe('kept\n');
		expect(sh(['rev-list', '--parents', '-1', commit]).trim()).toBe(`${commit} ${parent}`);
		expect(sh(['rev-parse', `${commit}^{tree}`]).trim()).toBe(tree);
		expect(state()).toBe(before);
		expect(readFileSync(join(root, 'kept.txt'), 'utf8')).toBe('unstaged edit\n');
	});
	it('gives two commits at the same time only their own files', async () => {
		const commit = (path: string) =>
			commitFiles(git, { parent, files: [{ path, bytes: path }], message: 'feat: mock' });
		const [left, right] = await Promise.all([commit('left.txt'), commit('right.txt')]);
		const names = (ref: string) => sh(['ls-tree', '--name-only', ref]).trim().split('\n');
		expect(names(left.commit)).toEqual(['kept.txt', 'left.txt']);
		expect(names(right.commit)).toEqual(['kept.txt', 'right.txt']);
		expect(new Set(indexes).size).toBe(2);
	});
	it('passes a Git failure on and removes the private index', async () => {
		const files = [{ path: '.git/config', bytes: 'x' }];
		await expect(commitFiles(git, { parent, files, message: 'm' })).rejects.toThrow();
		expect(indexes.length).toBeGreaterThan(0);
		expect(existsSync(dirname(indexes[0]!))).toBe(false);
	});
	it('commits only the named working files on the first parent', () => {
		writeFileSync(join(root, 'new.txt'), 'new\n');
		writeFileSync(join(root, 'kept.txt'), 'not named\n');
		const before = state();
		const run = (args: string[], index?: string) =>
			sh(args, index ? { GIT_INDEX_FILE: index } : {}).trim();
		const commit = commitWorkingFiles(run, {
			files: ['new.txt'],
			message: 'feat: mock',
			parents: [parent]
		});
		expect(show(commit, 'new.txt')).toBe('new\n');
		expect(show(commit, 'kept.txt')).toBe('kept\n');
		expect(state()).toBe(before);
	});
});
