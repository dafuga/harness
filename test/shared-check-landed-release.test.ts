import { execFileSync } from 'node:child_process';
import { join, resolve } from 'node:path';
import { expect, test } from 'vitest';
import { withTempDir } from './support/temporary';

const modules = {
	queue: resolve('scripts/shared-checks/checkQueue.ts'),
	worker: resolve('scripts/shared-checks/checkWorker.ts')
};

/** Runs the real queue and worker on a repository whose main moved after the request was made. */
async function checkAfterMainMoved(request: { release: boolean; on: 'main' | 'feature' }) {
	let outcome: { result: Record<string, unknown>; ran: unknown[]; commit: string } | undefined;
	await withTempDir('harness-landed-release-', async (home) => {
		const repo = join(home, 'repo');
		const git = (...args: string[]) =>
			execFileSync('git', ['-C', repo, ...args], { encoding: 'utf8' }).trim();
		execFileSync('git', ['init', '-q', '-b', 'main', repo]);
		git('config', 'user.name', 'Test');
		git('config', 'user.email', 'test@example.invalid');
		const commitOn = (message: string) => {
			git('commit', '-q', '--no-verify', '--allow-empty', '-m', message);
			return git('rev-parse', 'HEAD');
		};
		commitOn('first');
		if (request.on === 'feature') git('switch', '-q', '-c', 'feature');
		const commit = commitOn('candidate');
		git('switch', '-q', 'main');
		commitOn('later merge');
		const script = `
			import { CheckQueue } from ${JSON.stringify(modules.queue)};
			import { workCheckQueue } from ${JSON.stringify(modules.worker)};
			const [home, repo, commit, release] = process.argv.slice(1);
			const queue = new CheckQueue(home);
			const id = queue.add({ id: 'one', repo, commit, item: 'one', release: release === 'true', exact: true, priority: 'normal' });
			const ran = [];
			await workCheckQueue(queue, {
				signal: new AbortController().signal,
				report: async () => {},
				run: async (candidate) => {
					ran.push({ base: candidate.base, commit: candidate.commit });
					return { status: 'passed', checks: [], elapsedMs: 1 };
				}
			});
			console.log(JSON.stringify({ result: queue.result('one'), ran }));
			queue.close();`;
		const args = ['-e', script, join(home, 'queue'), repo, commit, String(request.release)];
		const printed = execFileSync('bun', args, { encoding: 'utf8', timeout: 30_000 });
		outcome = { ...JSON.parse(printed.trim().split('\n').at(-1)!), commit };
	});
	return outcome!;
}

test('a release of a commit already on main still runs after main moves', async () => {
	const { result, ran, commit } = await checkAfterMainMoved({ release: true, on: 'main' });
	expect(result).toMatchObject({ status: 'passed' });
	expect(ran).toEqual([{ base: commit, commit }]);
});

test.each([
	{ release: true, on: 'feature' as const },
	{ release: false, on: 'main' as const }
])('a candidate that can still change stays blocked: %o', async (request) => {
	const { result, ran } = await checkAfterMainMoved(request);
	expect(result).toMatchObject({ status: 'blocked', contextKind: 'stale-candidate' });
	expect(ran).toEqual([]);
});
