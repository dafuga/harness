import { randomUUID } from 'node:crypto';
import { mkdirSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { checkGit, emptyCheckCommit } from '../scripts/shared-checks/checkGit';
import { spawnSync } from 'node:child_process';
import { createTempDirectory } from './support/temporary';

const prefix = 'refs/harness/nuc/v1/';
const receipt = 'f'.repeat(64);
const origin = 'https://github.com/dafuga/harness.git';
let home: string;

beforeEach(async () => {
	home = await createTempDirectory('mock-nuc-');
	vi.stubEnv('HOME', home);
	vi.stubEnv('GIT_ALLOW_PROTOCOL', 'file');
	vi.stubEnv('GIT_CONFIG_GLOBAL', '/dev/null');
	vi.stubEnv('GIT_CONFIG_NOSYSTEM', '1');
	writeFileSync(join(home, 'sibling'), 'untouched');
});
afterEach(() => {
	vi.unstubAllEnvs();
	expect(readFileSync(join(home, 'sibling'), 'utf8')).toBe('untouched');
	rmSync(home, { recursive: true, force: true });
});

function queue() {
	const remote = join(home, 'queue.git');
	checkGit(home, ['init', '-q', '--bare', remote]);
	checkGit(home, ['init', '-q']);
	checkGit(home, ['remote', 'add', 'origin', remote]);
	const job = {
		base: 'a'.repeat(40),
		commit: 'b'.repeat(40),
		tree: 'c'.repeat(40),
		nonce: randomUUID(),
		signature: 'd'.repeat(64),
		owner: randomUUID(),
		expires: Date.now() + 850000
	};
	const lease = 'refs/harness/check-inflight/v1/' + job.tree;
	const claim = prefix + 'claims/' + job.nonce;
	const result = prefix + 'results/' + job.nonce;
	function publish(ref: string, message: string) {
		const oid = emptyCheckCommit(remote, message + '\n', true);
		checkGit(remote, ['update-ref', ref, oid]);
		return oid;
	}
	const renew = (owner: string, expires = Date.now() + 175000) =>
		publish(lease, ['Harness check lease v1', expires, owner].join('\n'));
	renew(job.owner);
	const offer = publish(prefix + 'offer', JSON.stringify(job));
	const ref = (key: string) => checkGit(remote, ['for-each-ref', '--format=%(objectname)', key]);
	return { remote, job, offer, claim, result, ref, renew, publish };
}

describe('MOCK NUC Git pull (file protocol only)', () => {
	test('claims once, follows renewal and binds the exact receipt to offer and claim', async () => {
		const { pullNuc } = await import('../scripts/shared-checks/checkNucPull');
		const q = queue();
		const run = vi.fn(async () => {
			expect(q.ref(q.claim)).toMatch(/^[a-f0-9]{40}$/);
			q.renew(q.job.owner);
			return receipt;
		});
		const signal = new AbortController().signal;
		await pullNuc(home, signal, run);
		const claim = q.ref(q.claim);
		const message = JSON.parse(checkGit(q.remote, ['show', '-s', '--format=%B', claim]));
		expect(message).toEqual({ offer: q.offer, worker: expect.stringMatching(/^[a-f0-9-]{36}$/) });
		expect(q.ref(q.result)).toBe(
			emptyCheckCommit(home, JSON.stringify({ offer: q.offer, claim, receipt }) + '\n', false)
		);
		await pullNuc(home, signal, run);
		expect(run).toHaveBeenCalledTimes(1);
		const { base, commit, tree, nonce, signature } = q.job;
		expect(run).toHaveBeenCalledWith(
			[base, commit, tree, nonce, signature],
			expect.any(AbortSignal)
		);
	});
	test.each([
		'foreign',
		'expired',
		'invalid',
		'claimed',
		'result',
		'stopped',
		'stale',
		'noncanonical'
	])('refuses %s work before execution', async (mode) => {
		const { pullNuc } = await import('../scripts/shared-checks/checkNucPull');
		const q = queue();
		const stop = new AbortController();
		if (mode === 'foreign') q.renew(randomUUID());
		if (mode === 'expired') q.renew(q.job.owner, Date.now() - 1);
		if (mode === 'invalid')
			q.publish(prefix + 'offer', JSON.stringify({ ...q.job, nonce: '../other' }));
		if (mode === 'stale')
			q.publish(prefix + 'offer', JSON.stringify({ ...q.job, expires: Date.now() - 1 }));
		if (mode === 'noncanonical')
			q.publish(prefix + 'offer', JSON.stringify({ ...q.job, command: 'other' }));
		if (mode === 'claimed') q.publish(q.claim, 'other');
		if (mode === 'result') q.publish(q.result, 'other');
		if (mode === 'stopped') stop.abort();
		const run = vi.fn(async () => receipt);
		await pullNuc(home, stop.signal, run);
		expect(run).not.toHaveBeenCalled();
		expect(q.ref(q.claim)).toBe(mode === 'claimed' ? emptyCheckCommit(home, 'other\n', false) : '');
	});
});

describe('MOCK NUC publication fences', () => {
	test.each(['lease', 'offer', 'claim', 'result', 'stop', 'failure', 'bad receipt'])(
		'suppresses publication after %s',
		async (mode) => {
			const { pullNuc } = await import('../scripts/shared-checks/checkNucPull');
			const q = queue();
			const stop = new AbortController();
			await pullNuc(home, stop.signal, async () => {
				if (mode === 'lease') q.renew(randomUUID());
				if (mode === 'offer') q.publish(prefix + 'offer', 'other');
				if (mode === 'claim') q.publish(q.claim, 'other');
				if (mode === 'result') q.publish(q.result, 'other');
				if (mode === 'stop') stop.abort();
				if (mode === 'failure') throw new Error('injected');
				return mode === 'bad receipt' ? 'bad' : receipt;
			});
			expect(q.ref(q.claim)).not.toBe('');
			expect(q.ref(q.result)).toBe(
				mode === 'result' ? emptyCheckCommit(home, 'other\n', false) : ''
			);
		}
	);
});

function machine() {
	const state = join(home, '.local/state/harness/shared-checks');
	const repo = join(state, 'linux-runtime');
	mkdirSync(join(repo, 'scripts/shared-checks'), { recursive: true });
	writeFileSync(join(repo, 'scripts/shared-checks/checkPrimaryShard.ts'), 'mock');
	checkGit(repo, ['init', '-q']);
	checkGit(repo, ['remote', 'add', 'origin', origin]);
	return {
		home,
		state,
		repo,
		node: 'dcnuc3',
		user: 'harness',
		platform: 'linux',
		arch: 'x64',
		ci: false,
		tool: () => true
	};
}

describe('MOCK NUC lifecycle', () => {
	test('default CLI refuses an unconfigured home without starting a worker', () => {
		const attempt = spawnSync('bun', ['scripts/shared-checks/checkNucActivation.ts'], {
			encoding: 'utf8',
			env: {
				HOME: home,
				PATH: process.env.PATH,
				GIT_ALLOW_PROTOCOL: 'file',
				// Bun otherwise writes its compile cache to HOME/Library on macOS.
				BUN_RUNTIME_TRANSPILER_CACHE_PATH: '0'
			},
			timeout: 5000
		});
		expect(attempt.stderr).toContain('NUC preflight refused');
		expect(attempt.status).toBe(75);
		expect(readdirSync(home)).toEqual(['sibling']);
	});
	test('preflight leaves both home and queue unchanged, rejects wrong host, trust, tools or conflicts', async () => {
		const { preflight } = await import('../scripts/shared-checks/checkNucActivation');
		const host = machine();
		const files = () => readdirSync(home, { recursive: true }).sort();
		const before = files();
		expect(preflight(host)).toBe(host.repo);
		expect(files()).toEqual(before);
		assertPreflightRejections(preflight, host);
	});
	test('stops without taking a second job and releases the worker lock on failure', async () => {
		const stop = new AbortController();
		const { serve } = await import('../scripts/shared-checks/checkNucActivation');
		const release = vi.fn();
		const pull = vi.fn(async () => {
			stop.abort();
			throw new Error('injected');
		});
		await serve(stop.signal, () => release, pull);
		expect(pull).toHaveBeenCalledTimes(1);
		expect(release).toHaveBeenCalledOnce();
	});
});

function assertPreflightRejections(
	preflight: (host: ReturnType<typeof machine>) => string,
	host: ReturnType<typeof machine>
) {
	for (const override of [
		{ user: 'root' },
		{ node: 'other' },
		{ platform: 'darwin' },
		{ arch: 'arm64' },
		{ ci: true },
		{ tool: () => false }
	])
		expect(() => preflight({ ...host, ...override })).toThrow();
	for (const remote of [['--push', 'origin'], ['origin']] as const) {
		checkGit(host.repo, ['remote', 'set-url', ...remote, 'https://example.invalid/repo']);
		expect(() => preflight(host)).toThrow();
		checkGit(host.repo, ['remote', 'set-url', ...remote, origin]);
	}
	for (const name of ['exact-worker', 'exact-pull', 'linux-worker.lock']) {
		const file = join(host.state, name);
		symlinkSync(join(home, 'sibling'), file);
		expect(() => preflight(host)).toThrow();
		rmSync(file);
	}
	rmSync(join(host.repo, 'scripts/shared-checks/checkPrimaryShard.ts'));
	expect(() => preflight(host)).toThrow();
}
