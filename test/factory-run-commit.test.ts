import { execFileSync } from 'node:child_process';
import { linkSync, mkdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { hostOutsideAdapter } from '../src/commands/development-tooling/factory-command/factoryRunAdapters';
import { withTempRepo } from './support/temporary';
import type { TemporaryRepo } from './support/temporary.types';

const branch = 'build/fixture';
const path = 'part.bin';
const paths = [path];
const tracked = 'out/files/' + path;

function fixture({ root, git }: TemporaryRepo) {
	git('commit', '-q', '--allow-empty', '-m', 'seed');
	git('switch', '-qc', branch);
	const out = join(root, 'out');
	const files = join(out, 'files');
	const file = join(files, path);
	const host = hostOutsideAdapter(root, out);
	const before = git('rev-parse', 'HEAD');
	const write = (content = 'fresh') => host('fs', 'write', { path, content });
	const commit = (request = {}) => host('git', 'commit', { paths, branch, ...request });
	return { host, out, files, file, before, write, commit };
}

test('commits this run’s exact binary and text bytes on its named branch, preserving other staged changes', () =>
	withTempRepo(async (repo) => {
		const { git, root } = repo;
		const { host, before, commit } = fixture(repo);
		writeFileSync(join(root, 'unrelated'), 'staged');
		git('add', 'unrelated');
		writeFileSync(join(root, 'unrelated'), 'unstaged');
		const bytes = Buffer.from([0, 255, 13, 10, 0]);
		await host('fs', 'write', { path, content: bytes.toString('base64'), encoding: 'base64' });
		await host('write-plan-files', 'write', { path: 'report.md', content: 'verified\n' });
		await host('fs', 'write', { path: 'omit', content: 'omit' });
		const result = await commit({ paths: [path, 'report.md'], branch: 'refs/heads/' + branch });
		const sha = git('rev-parse', branch);
		expect(result).toEqual({ commit: sha });
		expect(git('rev-parse', 'main')).toBe(before);
		expect(git('diff', '--name-only', before, sha)).toBe(tracked + '\nout/files/report.md');
		expect(execFileSync('git', ['show', sha + ':' + tracked], { cwd: root })).toEqual(bytes);
		expect(git('show', sha + ':out/files/report.md')).toBe('verified');
		expect(git('diff', '--cached', '--name-only')).toBe('unrelated');
		expect(git('show', ':unrelated')).toBe('staged');
		expect(readFileSync(join(root, 'unrelated'), 'utf8')).toBe('unstaged');
	}));

test('legacy git.commit accepts the latest write on the current symbolic branch', () =>
	withTempRepo(async (repo) => {
		const { host, write } = fixture(repo);
		await write('one');
		const saved = await write('two');
		const result = await host('git.commit', 'commit', { paths: [saved.path] });
		expect(repo.git('show', result.commit + ':' + tracked)).toBe('two');
		await expect(host('git.commit', 'commit', { paths })).rejects.toThrow();
	}));

test.each([
	['wrong branch', { branch: 'main' }],
	['conflicting ref', { ref: 'refs/heads/main' }],
	['blank branch', { branch: '' }],
	['missing file', { paths: [path, 'missing'] }],
	['empty list', { paths: [] }],
	['unrelated file', { paths: ['other'] }],
	['directory', { paths: ['nested'] }],
	['wildcard', { paths: ['*.bin'] }],
	['duplicate', { paths: [path, path] }],
	['traversal', { paths: ['../files/part.bin'] }]
] as const)('refuses %s without moving a ref or staging files', (_, request) =>
	withTempRepo(async (repo) => {
		const { files, before, write, commit } = fixture(repo);
		await write();
		mkdirSync(join(files, 'nested'));
		writeFileSync(join(files, 'nested', 'extra'), 'extra');
		writeFileSync(join(files, 'other'), 'unrelated');
		await expect(commit(request)).rejects.toThrow();
		expect(repo.git('rev-parse', 'HEAD')).toBe(before);
		expect(repo.git('diff', '--cached', '--name-only')).toBe('');
	})
);

test.each(['tampered', 'stale', 'detached', 'staged', 'symlink'])(
	'refuses a %s output or checkout',
	(state) =>
		withTempRepo(async (repo) => {
			const { file, out, before, write, commit } = fixture(repo);
			await write();
			if (state === 'tampered') writeFileSync(file, 'changed');
			if (state === 'detached') repo.git('switch', '-q', '--detach');
			if (state === 'staged') {
				repo.git('add', tracked);
				await write('second');
			}
			if (state === 'symlink') {
				rmSync(file);
				writeFileSync(join(out, 'sibling'), 'fresh');
				symlinkSync('../sibling', file);
			}
			const run =
				state === 'stale'
					? hostOutsideAdapter(repo.root, out)('git', 'commit', { paths })
					: commit();
			await expect(run).rejects.toThrow();
			expect(repo.git('rev-parse', 'HEAD')).toBe(before);
			expect(repo.git('diff', '--cached', '--name-only')).toBe(state === 'staged' ? tracked : '');
			if (state === 'staged') expect(repo.git('show', ':' + tracked)).toBe('fresh');
		})
);

test.each(['directory symlink', 'file symlink', 'hardlink'])(
	'refuses a write through a %s',
	(kind) =>
		withTempRepo(async (repo) => {
			const { file, out, files, write } = fixture(repo);
			const sibling = join(repo.root, path);
			writeFileSync(sibling, 'untouched');
			mkdirSync(out);
			if (kind === 'directory symlink') symlinkSync(repo.root, files);
			else {
				mkdirSync(files);
				if (kind === 'file symlink') symlinkSync(sibling, file);
				else linkSync(sibling, file);
			}
			await expect(write()).rejects.toThrow();
			expect(readFileSync(sibling, 'utf8')).toBe('untouched');
		})
);
