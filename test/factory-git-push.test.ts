import { Command } from 'commander';
import { BuildCommand } from '../src/commands/development-tooling/BuildCommand';
import * as runner from '../src/commands/development-tooling/factory-command/factoryRunRunner';
import { executeWriteInitialReceipt } from '../output/built-factories/UIBuildFactory/steps/write-initial-receipt/write-initial-receipt';
import { executeFinishBuild } from '../output/built-factories/UIBuildFactory/steps/finish-build/finish-build';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { hostOutsideAdapter } from '../src/commands/development-tooling/factory-command/factoryRunAdapters';
import { withTempRepo } from './support/temporary';
import type { TemporaryRepo } from './support/temporary.types';

beforeEach(() => {
	vi.stubEnv('GIT_ALLOW_PROTOCOL', 'file');
	vi.stubEnv('GIT_CONFIG_GLOBAL', '/dev/null');
	vi.stubEnv('GIT_CONFIG_NOSYSTEM', '1');
});
afterEach(() => {
	vi.unstubAllEnvs();
});

const branch = 'build/fixture';
const full = 'refs/heads/' + branch;

function fixture({ root, git }: TemporaryRepo) {
	const bare = join(root, 'remote.git');
	git('init', '--bare', '-q', bare);
	git('remote', 'add', 'origin', bare);
	git('commit', '--allow-empty', '-qm', 'fixture');
	const expected = git('rev-parse', 'HEAD');
	git('branch', branch);
	git('commit', '--allow-empty', '-qm', 'unrelated');
	const other = git('rev-parse', 'HEAD');
	const outside = hostOutsideAdapter(root, join(root, 'out'));
	const refs = () => git('--git-dir', bare, 'for-each-ref', '--format=%(objectname) %(refname)');
	return { bare, expected, other, outside, refs };
}

async function localBuild(root: string, flags: string[]) {
	const program = new Command();
	new BuildCommand().register(program);
	const stop = new Error('stop before model execution');
	const run = vi.spyOn(runner, 'runFactory').mockRejectedValue(stop);
	const cwd = vi.spyOn(process, 'cwd').mockReturnValue(root);
	try {
		const args = ['build', 'component', 'Tile', '--item', 'fixture', ...flags];
		await expect(program.parseAsync(args, { from: 'user' })).rejects.toBe(stop);
		expect(run.mock.calls[0][0]).toBe('UIBuildFactory');
		return run.mock.calls[0][1];
	} finally {
		cwd.mockRestore();
		run.mockRestore();
	}
}

async function checkLocalReceipts(root: string, refs: () => string, flags: string[]) {
	const { inputs, outsideAdapter } = await localBuild(root, flags);
	const git = (action: string, request: Record<string, unknown>) =>
		outsideAdapter!('git', action, request);
	const initial = await executeWriteInitialReceipt(
		{ 'validated-request': inputs, 'tracker-item': 'fixture' },
		{ git }
	);
	expect(refs(), 'initial receipt reached origin').toBe('');
	expect(initial['initial-receipt']).toMatchObject({ branch, pushed: false });
	const finished = await executeFinishBuild(
		{
			...initial,
			'landed-parts': { branch, parts: ['Tile'], target: 'component' },
			'test-factory-result': { passed: true }
		},
		{ git }
	);
	expect(finished.receipt).toMatchObject({ branch, pushed: false });
	expect(finished['build-sheet']).not.toHaveProperty('pushedBranch');
	expect(refs()).toBe('');
}

test.each(['push-branch', 'push'])('git:%s publishes only the requested branch tip', (action) =>
	withTempRepo(async (repo) => {
		const { git } = repo;
		const { outside, expected, other, refs } = fixture(repo);
		if (action === 'push-branch') {
			git('switch', '-qc', 'private/work');
			git('branch', '-f', branch, 'HEAD');
			await checkLocalReceipts(repo.root, refs, ['--no-publish']);
			await checkLocalReceipts(repo.root, refs, ['--input', 'publish=false']);
			expect(git('branch', '--show-current')).toBe('private/work');
			git('branch', '-f', branch, expected);
		}
		git('config', 'push.followTags', 'true');
		git('tag', '-a', 'sibling', '-m', 'not requested', expected);
		git('config', 'remote.origin.push', 'refs/heads/main:refs/heads/extra');
		const request = action === 'push' ? { ref: full, remote: 'origin' } : { branch };
		const result = await outside('git', action, request);
		expect(refs(), 'missing or incorrect remote branch').toBe(expected + ' ' + full);
		expect(result).toMatchObject({ ok: true, ...(action === 'push' ? { ref: full } : { branch }) });
		expect(git('rev-parse', 'HEAD')).toBe(other);
		await expect(outside('git', action, request)).rejects.toThrow();
		expect(refs()).toBe(expected + ' ' + full);
	})
);

test('design and plan refs publish their pinned commit to the named remote', () =>
	withTempRepo(async (repo) => {
		const { outside, expected, refs } = fixture(repo);
		repo.git('remote', 'rename', 'origin', 'review');
		const design = 'design/Sample-' + expected;
		const plan = 'refs/harness/build-plans/' + expected;
		await outside('git', 'push', { ref: design, remote: 'review' });
		await outside('git.push-build-plans', 'push-build-plans', { ref: plan, remote: 'review' });
		expect(refs().split('\n').sort()).toEqual(
			[expected + ' refs/heads/' + design, expected + ' ' + plan].sort()
		);
	}));

test('missing origin, nonexistent named remote and unknown source fail closed', () =>
	withTempRepo(async (repo) => {
		const { outside, refs } = fixture(repo);
		await expect(outside('git', 'push-branch', { branch, remote: 'missing' })).rejects.toThrow();
		await expect(outside('git', 'push', { ref: 'build/unknown' })).rejects.toThrow();
		repo.git('remote', 'remove', 'origin');
		await expect(outside('git', 'push', { ref: branch })).rejects.toThrow();
		await expect(outside('git', 'push-branch', { branch })).rejects.toThrow();
		expect(refs()).toBe('');
	}));

test('push rejects options, refspecs, ambiguous destinations and unconfigured URLs before writing', () =>
	withTempRepo(async (repo) => {
		const { outside, refs, bare } = fixture(repo);
		for (const request of [
			{ ref: '--all' },
			{ ref: 'main' },
			{ ref: 'refs/heads/main' },
			{ ref: 'refs/heads/-bad' },
			{ ref: 'build/../escape' },
			{ ref: 'HEAD' },
			{ ref: 'refs/tags/new' },
			{ ref: ':' + full },
			{ ref: '+' + full },
			{ ref: full + ':refs/heads/other' },
			{ ref: full, branch: 'build/other' },
			{ ref: full, remote: bare },
			{ ref: full, remote: '--mirror' },
			{ ref: full, remote: '  ' }
		]) {
			await expect(outside('git', 'push', request)).rejects.toThrow();
		}
		expect(refs()).toBe('');
	}));

test('multiple push endpoints cannot fan out a scoped write', () =>
	withTempRepo(async (repo) => {
		const { outside, refs, bare } = fixture(repo);
		repo.git('config', '--add', 'remote.origin.pushurl', bare);
		repo.git('config', '--add', 'remote.origin.pushurl', bare);
		await expect(outside('git', 'push-branch', { branch })).rejects.toThrow();
		expect(refs()).toBe('');
	}));

test('receive hook rejection is a failure and preserves the previous tip', () =>
	withTempRepo(async (repo) => {
		const { outside, refs, bare, expected } = fixture(repo);
		repo.git('push', '-q', 'origin', full);
		repo.git('branch', '-f', branch, 'HEAD');
		writeFileSync(join(bare, 'hooks', 'pre-receive'), '#!/bin/sh\nexit 1\n', { mode: 0o755 });
		await expect(outside('git', 'push-branch', { branch })).rejects.toThrow();
		expect(refs()).toBe(expected + ' ' + full);
	}));

test('read back the exact remote SHA even after a successful push process', () =>
	withTempRepo(async (repo) => {
		const { outside, refs, bare, expected } = fixture(repo);
		repo.git('branch', '-f', branch, 'HEAD');
		writeFileSync(
			join(bare, 'hooks', 'post-receive'),
			'#!/bin/sh\ngit update-ref ' + full + ' ' + expected + '\n',
			{ mode: 0o755 }
		);
		await expect(outside('git', 'push', { ref: full, remote: 'origin' })).rejects.toThrow();
		expect(refs()).toBe(expected + ' ' + full);
	}));
