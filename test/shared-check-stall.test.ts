import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { expect, test } from 'vitest';
import { withTempDir } from './support/temporary';

const module = (name: string) => JSON.stringify(resolve(`scripts/shared-checks/${name}.ts`));
const script = `
	import { CheckQueue } from ${module('checkQueue')};
	import { workCheckQueue } from ${module('checkWorker')};
	import { trackCheckStep } from ${module('checkStall')};
	const [repo, home, head] = process.argv.slice(1);
	const queue = new CheckQueue(home);
	const request = (id) => ({ id, repo, item: 'fixture123', commit: head, base: head, priority: 'normal', release: false });
	const deps = (run) => ({ run, note: async () => {}, signal: new AbortController().signal, stallLimitMs: 300 });
	const waitForAbort = (_tree, _release, signal) => new Promise((_, reject) =>
		signal.addEventListener('abort', () => reject(signal.reason), { once: true }));
	const longStep = () => trackCheckStep(() => Bun.sleep(900)).then(() => ({ status: 'passed', checks: [], elapsedMs: 900 }));
	queue.add(request('stalled'));
	await workCheckQueue(queue, deps(waitForAbort));
	queue.add(request('working'));
	await workCheckQueue(queue, deps(longStep));
	const relatched = await queue.work(async () => {});
	console.log(JSON.stringify({ stalled: queue.result('stalled'), working: queue.result('working')?.status, relatched }));
	queue.close();
`;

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
		const out = execFileSync('bun', ['-e', script, repo, join(folder, 'home'), head], {
			encoding: 'utf8',
			timeout: 30_000
		});
		const result = JSON.parse(out.trim().split('\n').pop()!);
		expect(result.stalled).toMatchObject({ status: 'blocked', batch: [head] });
		expect(result.stalled.detail).toContain('made no progress for 30 minutes');
		expect(result.working).toBe('passed');
		expect(result.relatched).toBe(true);
	});
});

test('MOCK rejects a peer result when its lease changes before the first renewal', async () => {
	await withTempDir('shared-check-owner-', (repo) => {
		const remote = join(repo, 'remote.git');
		execFileSync('git', ['init', '-q', repo]);
		execFileSync('git', ['init', '--bare', '-q', remote]);
		const proof = `
			import { withSharedCheckLease } from ${module('checkLease')};
			import { checkGit, emptyCheckCommit } from ${module('checkGit')};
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
