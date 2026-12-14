import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { hostOutsideAdapter } from '../src/commands/development-tooling/factory-command/factoryRunAdapters';
import { designInputs } from '../src/commands/development-tooling/factory-command/uiDesignRun';
import { executePublishDesign } from '../output/built-factories/UIDesignFactory/steps/publish-design/publish-design';
import { executePublishAndPostReview } from '../output/built-factories/UIPlanFactory/steps/publish-and-post-review/publish-and-post-review';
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

test.each(['push-branch', 'push'])('git:%s publishes only the requested branch tip', (action) =>
	withTempRepo(async (repo) => {
		const { git } = repo;
		const { outside, expected, other, refs } = fixture(repo);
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

test('gitPushAction reports redacted Git reason without disclosing remote path or credentials', () =>
	withTempRepo(async (repo) => {
		const { outside, bare, expected } = fixture(repo);
		await outside('git', 'push-branch', { branch });
		const noopErr = await outside('git', 'push-branch', { branch }).catch((e: Error) => e);
		expect(noopErr).toMatchObject({ code: 'E_GIT_PUSH_FAILED' });
		expect((noopErr as Error).message).toMatch(/up to date/i);
		expect((noopErr as Error).message).not.toContain(bare);

		repo.git('branch', '-f', branch, 'HEAD');
		writeFileSync(
			join(bare, 'hooks', 'pre-receive'),
			'#!/bin/sh\necho "custom policy rejected Bearer secret-token-123456" >&2\nexit 1\n',
			{ mode: 0o755 }
		);
		const hookErr = await outside('git', 'push-branch', { branch }).catch((e: Error) => e);
		expect(hookErr).toMatchObject({ code: 'E_GIT_PUSH_FAILED' });
		expect((hookErr as Error).message).toMatch(/policy rejected/i);
		expect((hookErr as Error).message).not.toContain('secret-token-123456');
		expect((hookErr as Error).message).not.toContain(bare);
		expect(repo.git('--git-dir', bare, 'rev-parse', full)).toBe(expected);
	}));

test('git:push-branch fetches, reapplies non-overlapping commit on moved remote branch without force, and refuses conflicts', () =>
	withTempRepo(async (repo) => {
		const { outside, bare } = fixture(repo);
		// Push initial branch tip to bare remote.
		await outside('git', 'push-branch', { branch });
		const base = repo.git('rev-parse', full);
		// Simulate another parallel builder advancing the remote branch with a different file.
		const peerDir = join(repo.root, 'peer');
		repo.git('clone', '-q', bare, peerDir);
		repo.git('-C', peerDir, 'config', 'user.email', 'peer@example.invalid');
		repo.git('-C', peerDir, 'config', 'user.name', 'Peer');
		repo.git('-C', peerDir, 'checkout', '-q', branch);
		writeFileSync(join(peerDir, 'peer.txt'), 'from peer\n');
		repo.git('-C', peerDir, 'add', 'peer.txt');
		repo.git('-C', peerDir, 'commit', '-qm', 'peer commit');
		repo.git('-C', peerDir, 'push', '-q', 'origin', branch);
		const peerTip = repo.git('-C', peerDir, 'rev-parse', 'HEAD');

		// Create a local commit on `branch` touching a different file, leaving HEAD/worktree untouched.
		const localDir = join(repo.root, 'local-work');
		repo.git('clone', '-q', bare, localDir);
		repo.git('-C', localDir, 'config', 'user.email', 'local@example.invalid');
		repo.git('-C', localDir, 'config', 'user.name', 'Local');
		repo.git('-C', localDir, 'checkout', '-q', '-b', branch, base);
		writeFileSync(join(localDir, 'mine.txt'), 'from mine\n');
		repo.git('-C', localDir, 'add', 'mine.txt');
		repo.git('-C', localDir, 'commit', '-qm', 'local commit');
		const localCommit = repo.git('-C', localDir, 'rev-parse', 'HEAD');
		repo.git('fetch', '-q', localDir, `${localCommit}:${full}`);

		// Push must fetch peerTip, reapply mine.txt on top without force, and succeed.
		await expect(outside('git', 'push-branch', { branch })).resolves.toMatchObject({
			ok: true,
			branch
		});
		const landed = repo.git('--git-dir', bare, 'rev-parse', full);
		expect(repo.git('--git-dir', bare, 'rev-parse', `${landed}^`)).toBe(peerTip);
		expect(repo.git('--git-dir', bare, 'show', `${landed}:peer.txt`)).toBe('from peer');
		expect(repo.git('--git-dir', bare, 'show', `${landed}:mine.txt`)).toBe('from mine');

		// Conflicting edit on same file must fail closed and preserve remote tip (never force push).
		repo.git('-C', peerDir, 'pull', '-q', 'origin', branch);
		writeFileSync(join(peerDir, 'mine.txt'), 'peer conflict\n');
		repo.git('-C', peerDir, 'add', 'mine.txt');
		repo.git('-C', peerDir, 'commit', '-qm', 'peer conflict');
		repo.git('-C', peerDir, 'push', '-q', 'origin', branch);
		const conflictTip = repo.git('-C', peerDir, 'rev-parse', 'HEAD');

		repo.git('-C', localDir, 'checkout', '-q', branch);
		writeFileSync(join(localDir, 'mine.txt'), 'local conflict\n');
		repo.git('-C', localDir, 'add', 'mine.txt');
		repo.git('-C', localDir, 'commit', '-qm', 'local conflict');
		const conflictLocal = repo.git('-C', localDir, 'rev-parse', 'HEAD');
		repo.git('fetch', '-q', localDir, `+${conflictLocal}:${full}`);
		await expect(outside('git', 'push-branch', { branch })).rejects.toMatchObject({
			code: 'E_GIT_PUSH_FAILED'
		});
		expect(repo.git('--git-dir', bare, 'rev-parse', full)).toBe(conflictTip);
	}));

test('design and plan do not push by default (no flag leaves bare remote unchanged); --publish on unpushed branch refuses and names count', () =>
	withTempRepo(async (repo) => {
		const { root, git } = repo;
		const bare = join(root, 'remote.git');
		git('init', '--bare', '-q', bare);
		git('remote', 'add', 'origin', bare);
		git('commit', '--allow-empty', '-qm', 'base main');
		git('push', '-q', 'origin', 'main');
		const baseMain = git('rev-parse', 'HEAD');
		const refs = () => git('--git-dir', bare, 'for-each-ref', '--format=%(objectname) %(refname)');
		const outside = hostOutsideAdapter(root, join(root, 'out'));

		// 1. Default (no --publish flag): designInputs sets no-publish=true -> publish-design leaves remote unchanged.
		const defaultDesign = designInputs({}, {}, { name: 'FeedbackWidget', budget: 2, item: '33w6av' });
		expect(defaultDesign['no-publish']).toBe(true);
		const designStepRes = await executePublishDesign(
			{
				...defaultDesign,
				'canvas-name': 'feedback-widget',
				'run-json': {
					canvas: 'feedback-widget',
					status: 'saved',
					'self-check-status': 'clean',
					'effective-artboards': [{ title: 'FeedbackWidget Desktop', width: 1440, height: 900 }]
				},
				'revised-artboards': [],
				'revised-html': '<!doctype html><html><body><main>FeedbackWidget</main></body></html>'
			},
			{
				git: async (action, req) =>
					action === 'push' ? outside('git', 'push', req) : { ok: true, commit: baseMain },
				tracker: async () => ({ ok: true })
			}
		);
		expect(designStepRes['published-commit']).toBe('no-publish');
		expect(refs()).toBe(`${baseMain} refs/heads/main`);

		// Plan publish-and-post-review with no-publish=true also leaves remote unchanged.
		const planStepRes = await executePublishAndPostReview(
			{ 'target name': 'FeedbackWidget', 'no-publish': true, 'out-dir': join(root, 'out') },
			{
				'git.commit': async () => ({ ok: true, commit: baseMain }),
				'git.push-registry': async (_action, req) => outside('git', 'push', req),
				'git.push-build-plans': async (_action, req) => outside('git', 'push', req),
				'tracker.flag-review': async () => ({ ok: true })
			}
		);
		expect(planStepRes['local commit']).toBe('no-publish');
		expect(refs()).toBe(`${baseMain} refs/heads/main`);

		// 2. --publish on an unpushed branch carrying 3 local commits ahead of origin/main: refused with exact count.
		git('checkout', '-q', '-b', 'feat/unpushed-work');
		git('commit', '--allow-empty', '-qm', 'unpushed 1');
		git('commit', '--allow-empty', '-qm', 'unpushed 2');
		git('commit', '--allow-empty', '-qm', 'unpushed 3');
		git('commit', '--allow-empty', '-qm', 'design commit on top of unpushed branch');
		const dirtyDesignSha = git('rev-parse', 'HEAD');
		const dirtyRef = `design/feedback-widget-${dirtyDesignSha}`;
		const err = await outside('git', 'push', { ref: dirtyRef, remote: 'origin' }).catch((e: Error) => e);
		expect(err).toMatchObject({ code: 'E_GIT_PUSH_UNPUSHED_ANCESTORS' });
		expect((err as Error).message).toContain('3 unpushed commit(s)');
		expect(refs()).toBe(`${baseMain} refs/heads/main`);

		// 3. --publish on a design commit directly on top of origin/main (0 unpushed ancestors): succeeds.
		git('checkout', '-q', '-b', 'design-clean', baseMain);
		git('commit', '--allow-empty', '-qm', 'design commit directly on origin/main');
		const cleanDesignSha = git('rev-parse', 'HEAD');
		const cleanRef = `design/feedback-widget-${cleanDesignSha}`;
		await expect(outside('git', 'push', { ref: cleanRef, remote: 'origin' })).resolves.toMatchObject({
			ok: true,
			ref: cleanRef
		});
		expect(refs().split('\n').sort()).toEqual(
			[`${baseMain} refs/heads/main`, `${cleanDesignSha} refs/heads/${cleanRef}`].sort()
		);
	}));
