import { execFileSync } from 'node:child_process';
import { rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { fixture } from './shared-checks.fixture';
import { checkModule, peerProof, stallScript } from './shared-check-stall.fixture';
import { withTempDir } from './support/temporary';

test('a worker with no running step for the stall limit releases the queue with a blocked result', async () => {
	await withTempDir('shared-check-stall-', (folder) => {
		const repo = join(folder, 'repo');
		execFileSync('git', ['init', '-q', repo]);
		writeFileSync(join(repo, 'a.txt'), 'a');
		execFileSync('git', ['-C', repo, 'add', '.']);
		execFileSync('git', [
			'-C',
			repo,
			'-c',
			'user.name=T',
			'-c',
			'user.email=t@e.invalid',
			'commit',
			'-qm',
			'a'
		]);
		const head = execFileSync('git', ['-C', repo, 'rev-parse', 'HEAD'], {
			encoding: 'utf8'
		}).trim();
		const out = execFileSync('bun', ['-e', stallScript, repo, join(folder, 'home'), head], {
			encoding: 'utf8',
			timeout: 30_000
		});
		const result = JSON.parse(out.trim().split('\n').pop()!);
		expect(result.stalled).toMatchObject({ status: 'blocked', batch: [head] });
		expect(result.stalled.detail).toContain('made no progress for 30 minutes');
		expect(result.working).toBe('passed');
		expect(result.relatched).toBe(true);
		expect(result.first).toBe('failed');
		expect(result.remaining, 'bound failed bisection before publishing results').toBe(22);
		expect(result.runs).toBe(3);
		expect(result.peak).toBe(2);
		expect(result.pairs[0]).toHaveLength(2);
		expect(result.pairs[0]).toEqual(result.pairs[1]);
		expect(result.pairs[2]).toEqual(result.pairs[3]);
		expect(new Set(result.pairs.flat()).size).toBe(4);
	});
}, 35_000);

test('MOCK rejects a peer result when its lease changes before the first renewal', async () => {
	await withTempDir('shared-check-owner-', (repo) => {
		const remote = join(repo, 'remote.git');
		execFileSync('git', ['init', '-q', repo]);
		execFileSync('git', ['init', '--bare', '-q', remote]);
		const proof = `
			import { withSharedCheckLease } from ${checkModule('checkLease')};
			import { checkGit, emptyCheckCommit } from ${checkModule('checkGit')};
			const [repo, remote] = process.argv.slice(1);
			const tree = 'a'.repeat(40);
			const ref = 'refs/harness/check-inflight/v1/' + tree;
			const other = emptyCheckCommit(repo, 'other owner', true);
			const run = (fn) => withSharedCheckLease({ repo, tree }, remote, new AbortController().signal, fn, true);
			const initial = await run(async () => 'accepted');
			const replaced = await run(async () => {
				checkGit(repo, ['push', '--force', remote, other + ':' + ref]);
				return 'accepted';
			}).catch(() => 'lost');
			console.log(JSON.stringify({ initial, replaced, retained: checkGit(remote, ['rev-parse', ref]) === other }));
		`;
		const result = execFileSync('bun', ['-e', proof, repo, remote], {
			encoding: 'utf8',
			timeout: 15_000
		});
		expect(JSON.parse(result)).toEqual({ initial: 'accepted', replaced: 'lost', retained: true });
	});
});

function runPeer(mode: string) {
	const inputs = fixture();
	const { folder, repo, home, first, second } = inputs;
	try {
		const output = execFileSync('bun', ['-e', peerProof, repo, home, first, second, mode], {
			encoding: 'utf8',
			timeout: 20_000
		});
		return { ...JSON.parse(output), second };
	} finally {
		rmSync(folder, { recursive: true, force: true });
	}
}

test('MOCK one Linux worker overlaps the primary under one latch and reports exact checks', () => {
	const proof = runPeer('valid');
	expect(proof.calls, 'one NUC claim while the primary is busy').toEqual([
		[proof.second, false, false]
	]);
	expect(proof.receipts).toEqual(['peer', 'duplicate']);
	expect(proof.result.testedCommit).toBe(proof.second);
	expect(proof.result.checks.map(({ id }: { id: string }) => id)).toEqual([
		'test/resource-scripts.test.ts',
		'test/tracker-ember-routing.test.ts'
	]);
	expect(proof.pending).toEqual([]);
}, 25_000);

test.each(['off', 'missing', 'unknown', 'full', 'browser', 'heavy', 'mac', 'shell', 'setup'])(
	'MOCK keeps %s on the authority',
	(mode) => {
		const proof = runPeer(mode);
		expect(proof.calls).toEqual([]);
		expect(proof.pending).toEqual(['peer', 'duplicate']);
	},
	25_000
);

test.each(['lost', 'stale', 'tree', 'partial', 'replay', 'disconnect', 'cancel'])(
	'MOCK rejects %s without a Linux receipt',
	(mode) => {
		const proof = runPeer(mode);
		expect(proof.calls).toHaveLength(1);
		expect(proof.receipts).toEqual([]);
		expect(proof.pending).toEqual(mode === 'cancel' ? ['duplicate'] : ['peer', 'duplicate']);
	},
	25_000
);
