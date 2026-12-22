import type * as ChildProcess from 'node:child_process';
import { join } from 'node:path';
import { writeFile } from 'node:fs/promises';
import { expect, test, vi } from 'vitest';
import { checkCommit, checkGit, checkRepository } from '../scripts/shared-checks/checkGit';
import { currentCheckPlacement } from '../scripts/shared-checks/checkPrimaryDispatch';
import { evaluateCandidate } from '../scripts/shared-checks/checkPrimaryHostLeases';
import { withTempDir } from './support/temporary';

const tracker = vi.hoisted(() => ({ status: 0, stdout: '', args: [] as string[] }));
vi.mock('node:child_process', async (importOriginal) => {
	const real = await importOriginal<typeof ChildProcess>();
	return {
		...real,
		spawnSync: (bin: string, args: string[], options: object) => {
			if (!bin.endsWith('/tracker')) return real.spawnSync(bin, args, options);
			tracker.args = args;
			return { status: tracker.status, stdout: tracker.stdout };
		}
	};
});

const host = (node: string, status: string, fits = true, reasons: string[] = []) => ({
	node,
	status,
	fits,
	reasons
});

test('the check Git helper reports failures and resolves commits and the shared repository', () =>
	withTempDir('check-git-', async (dir) => {
		checkGit(dir, ['init', '-q']);
		checkGit(dir, ['config', 'user.email', 'check@example.invalid']);
		checkGit(dir, ['config', 'user.name', 'Check']);
		await writeFile(join(dir, 'a'), 'a');
		checkGit(dir, ['add', 'a']);
		checkGit(dir, ['commit', '-qm', 'a']);
		expect(checkCommit(dir, 'HEAD')).toBe(checkGit(dir, ['rev-parse', 'HEAD']));
		expect(checkRepository(dir).endsWith('.git')).toBe(true);
		expect(() => checkCommit(dir, '--all')).toThrow('git rev-parse exited');
		expect(() => checkCommit(dir, 'missing')).toThrow('git rev-parse exited');
	}));

test('placement asks the tracker for the memory needed and keeps only healthy hosts', () => {
	tracker.status = 0;
	tracker.stdout = JSON.stringify({ ranked: [host('a', 'ok'), host('b', 'offline')] });
	expect(currentCheckPlacement(1500)?.ranked.map((row) => row.node)).toEqual(['a']);
	expect(tracker.args).toEqual(['place', '--kind', 'build', '--needs-ram', '2', '--json']);
	expect(currentCheckPlacement(undefined, true)?.ranked).toHaveLength(2);
	expect(tracker.args).toEqual(['place', '--kind', 'build', '--json']);
});

test('placement is unknown when the tracker fails or answers anything else', () => {
	tracker.status = 1;
	expect(currentCheckPlacement()).toBeUndefined();
	tracker.status = 0;
	for (const stdout of ['nonsense', '{}', JSON.stringify({ ranked: [{ node: 'a' }] })]) {
		tracker.stdout = stdout;
		expect(currentCheckPlacement()).toBeUndefined();
	}
});

test('a host is admitted only when reported healthy, fitting and under its lease cap', () => {
	const placement = { ranked: [] } as never;
	const judge = (entry: object | undefined, extra: object = {}) =>
		evaluateCandidate('a', 0, entry as never, { placement, ...extra } as never);
	expect(judge(host('a', 'ok'))).toMatchObject({ available: true, fits: true, maxLeases: 1 });
	expect(judge(host('a', 'ok'), { placement: undefined }).reason).toBe('placement unavailable');
	expect(judge(undefined).reason).toBe('host not reported');
	expect(judge(host('a', 'offline'))).toMatchObject({ available: false, reason: 'host offline' });
	expect(judge(host('a', 'ok', false, ['ram']))).toMatchObject({
		available: true,
		fits: false,
		reason: 'capacity insufficient (ram)'
	});
	expect(judge(host('a', 'ok', false)).reason).toBe('capacity insufficient');
	expect(judge(host('a', 'ok'), { activeLeases: new Map([['a', 1]]) }).reason).toBe(
		'lease cap reached (1/1)'
	);
	expect(
		judge(host('a', 'ok'), { activeLeases: new Map([['a', 1]]), maxLeases: new Map([['a', 2]]) })
			.fits
	).toBe(true);
	expect(judge(host('a', 'ok'), { defaultMaxLeases: 0.5 }).reason).toBe('lease cap reached (0/0)');
});
