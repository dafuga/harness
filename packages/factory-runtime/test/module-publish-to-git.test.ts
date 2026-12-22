import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { publishToGit } from '../src/workflows/factory-line/modules/publishToGit';

const sha = 'a'.repeat(40);
const other = 'b'.repeat(40);
const publish = publishToGit({ allow: ['topic', 'plan'] });

function fakeGit(replies: { push?: string; readback?: string; urls?: string; pushUrls?: string }) {
	const calls: string[] = [];
	const git = (args: string[]) => {
		calls.push(args.join(' '));
		if (args[0] === 'show-ref' || args[0] === 'rev-parse') return sha + '\n';
		if (args[0] === 'remote')
			return (args[2] === '--push' ? replies.pushUrls : null) ?? replies.urls ?? 'url';
		if (args[0] === 'push') return replies.push ?? 'To url\n \trefs\nDone\n';
		if (args[0] === 'ls-remote') return replies.readback ?? `${sha}\t${args.at(-1)}\n`;
		return '';
	};
	return { git, calls, pushes: () => calls.filter((call) => call.startsWith('push ')) };
}

const code = (promise: Promise<unknown>) =>
	promise.then(
		() => 'passed',
		(error: { code?: string }) => error.code
	);

describe('publish-to-git', () => {
	it('pushes the exact commit and reads it back', async () => {
		const fake = fakeGit({});
		const result = await publish(fake.git, { ref: 'build/x', remote: 'origin' });
		expect(result).toEqual({ ref: 'build/x', dest: 'refs/heads/build/x', sha });
		expect(fake.pushes()).toEqual([
			`push --porcelain --no-thin --no-follow-tags --recurse-submodules=no -- origin ${sha}:refs/heads/build/x`
		]);
	});
	it('pushes a plan ref named by its commit', async () => {
		const ref = 'refs/harness/build-plans/' + sha;
		const fake = fakeGit({});
		expect((await publish(fake.git, { ref, remote: 'origin' })).dest).toBe(ref);
	});
	it('refuses before any push', async () => {
		const bad = 'E_BAD_ACTION_REQUEST';
		for (const [request, replies, expected] of [
			[{ ref: 'main' }, {}, bad],
			[{ ref: 'refs/heads/master' }, {}, bad],
			[{ ref: 'hub-finish-batch' }, {}, bad],
			[{ ref: 'refs/heads/Main' }, {}, bad],
			[{ ref: 'HEAD' }, {}, bad],
			[{ ref: 'refs/tags/v1' }, {}, bad],
			[{ ref: 'design/Name-' + other }, {}, bad],
			[{ ref: 'build/x', expectedCommit: other }, {}, 'E_GIT_PUSH_FAILED'],
			[{ ref: 'build/x', remote: '--mirror' }, {}, bad],
			[{ ref: 'build/x' }, { urls: 'one\ntwo' }, bad],
			[{ ref: 'build/x' }, { pushUrls: 'elsewhere' }, bad]
		] as const) {
			const fake = fakeGit(replies);
			expect(await code(publish(fake.git, { remote: 'origin', ...request }))).toBe(expected);
			expect(fake.pushes()).toEqual([]);
		}
	});
	it('fails a no-op push and a different readback', async () => {
		for (const replies of [{ push: 'To url\n=\trefs\nDone' }, { readback: `${other}\tx` }]) {
			const fake = fakeGit(replies);
			const result = publish(fake.git, { ref: 'build/x', remote: 'origin' });
			expect(await code(result)).toBe('E_GIT_PUSH_FAILED');
		}
	});
	it('never passes on what Git said', async () => {
		const git = () => {
			throw new Error('https://token@example.test refused');
		};
		await expect(publish(git, { ref: 'build/x', remote: 'origin' })).rejects.toThrow(
			'E_GIT_PUSH_FAILED: Could not resolve, push or verify the requested Git ref'
		);
	});
	it('allows only build branches under build', async () => {
		const buildOnly = publishToGit({ allow: ['build'] });
		const fake = fakeGit({});
		const topicRef = buildOnly(fake.git, { ref: 'feature/x', remote: 'origin' });
		expect(await code(topicRef)).toBe('E_BAD_ACTION_REQUEST');
		expect(fake.pushes()).toEqual([]);
		const result = await buildOnly(fake.git, { ref: 'build/x', remote: 'origin' });
		expect(result.dest).toBe('refs/heads/build/x');
	});
	it('limits the refs to the allowed kinds and refuses bad settings', async () => {
		const topicOnly = publishToGit({ allow: ['topic'] });
		const ref = 'refs/harness/build-plans/' + sha;
		const result = topicOnly(fakeGit({}).git, { ref, remote: 'origin' });
		expect(await code(result)).toBe('E_BAD_ACTION_REQUEST');
		expect(() => publishToGit({ allow: [] })).toThrow('Invalid publish-to-git settings');
	});
});

/** A checkout and a bare local remote; no user or system Git config, no network. */
function withRemote(run: (git: (args: string[]) => string, bare: string) => Promise<void>) {
	const root = mkdtempSync(join(tmpdir(), 'publish-test-'));
	const env = {
		PATH: process.env.PATH,
		GIT_CONFIG_GLOBAL: '/dev/null',
		GIT_CONFIG_NOSYSTEM: '1',
		GIT_ALLOW_PROTOCOL: 'file',
		GIT_AUTHOR_NAME: 'mock',
		GIT_AUTHOR_EMAIL: 'mock@example.test',
		GIT_COMMITTER_NAME: 'mock',
		GIT_COMMITTER_EMAIL: 'mock@example.test'
	};
	const git = (args: string[]) =>
		execFileSync('git', args, { cwd: root, env, encoding: 'utf8', stdio: 'pipe' });
	const bare = join(root, 'remote.git');
	git(['init', '-q']);
	git(['init', '--bare', '-q', bare]);
	git(['remote', 'add', 'origin', bare]);
	git(['commit', '--allow-empty', '-qm', 'base']);
	git(['branch', 'build/x']);
	return run(git, bare).finally(() => rmSync(root, { recursive: true, force: true }));
}

describe('publish-to-git against a real remote', () => {
	const refs = (git: (args: string[]) => string, bare: string) =>
		git(['--git-dir', bare, 'for-each-ref', '--format=%(refname)']).trim();

	it('sends only the asked branch, whatever the push config says', () =>
		withRemote(async (git, bare) => {
			git(['tag', '-a', 'sibling', '-m', 'not asked']);
			git(['config', 'push.followTags', 'true']);
			git(['config', 'remote.origin.push', 'refs/heads/build/x:refs/heads/extra']);
			await publish(git, { ref: 'build/x', remote: 'origin' });
			expect(refs(git, bare)).toBe('refs/heads/build/x');
		}));
	it('writes nothing for refspecs, options, bad names or a second push address', () =>
		withRemote(async (git, bare) => {
			const bad = ['--all', ':build/x', '+build/x', 'build/x:other', 'build/../x', '-bad'];
			for (const ref of bad)
				await expect(publish(git, { ref, remote: 'origin' })).rejects.toThrow();
			await expect(publish(git, { ref: 'build/x', remote: bare })).rejects.toThrow();
			git(['config', '--add', 'remote.origin.pushurl', bare]);
			git(['config', '--add', 'remote.origin.pushurl', bare]);
			await expect(publish(git, { ref: 'build/x', remote: 'origin' })).rejects.toThrow();
			expect(refs(git, bare)).toBe('');
		}));
	it('fails when the remote hook rejects the push', () =>
		withRemote(async (git, bare) => {
			writeFileSync(join(bare, 'hooks', 'pre-receive'), '#!/bin/sh\nexit 1\n', { mode: 0o755 });
			const result = publish(git, { ref: 'build/x', remote: 'origin' });
			expect(await code(result)).toBe('E_GIT_PUSH_FAILED');
			expect(refs(git, bare)).toBe('');
		}));
});
