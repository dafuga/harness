import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { expect, test } from 'vitest';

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

test('a worker with no running step for the stall limit releases the queue with a blocked result', () => {
	const folder = mkdtempSync(join(tmpdir(), 'shared-check-stall-'));
	try {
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
	} finally {
		rmSync(folder, { recursive: true, force: true });
	}
});
