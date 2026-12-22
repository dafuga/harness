import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import {
	noteUnits,
	timedRun
} from '../src/commands/development-tooling/factory-command/LandFactory/runTimes';
import { phase } from '../src/utils/development-tooling/buildTiming';

let folder = '';
beforeEach(() => {
	vi.useFakeTimers({ toFake: ['setTimeout', 'Date', 'performance'] });
	folder = mkdtempSync(join(tmpdir(), 'run-times-'));
	vi.stubEnv('HARNESS_TIMES_FILE', join(folder, 'deep/times.jsonl'));
	vi.spyOn(console, 'error').mockImplementation(() => undefined);
});
afterEach(() => {
	vi.useRealTimers();
	vi.unstubAllEnvs();
	vi.restoreAllMocks();
	rmSync(folder, { recursive: true, force: true });
});
const lines = () =>
	readFileSync(join(folder, 'deep/times.jsonl'), 'utf8')
		.trim()
		.split('\n')
		.map((text) => JSON.parse(text));
// A fake clock: the stages take exactly this long however busy the computer is.
const pause = (ms: number) => () => vi.advanceTimersByTimeAsync(ms).then(() => undefined);

test('every run leaves one line whose stages add up, passed or failed', async () => {
	await timedRun({ kind: 'land', what: '#7', item: 'a1' }, async () => {
		await phase('step', () => phase('units', pause(40)), 'run-units');
		await phase('step', pause(20), 'merge-change');
		noteUnits([{ id: 'card-phone', elapsedMs: 9000 }]);
		noteUnits([{ id: 'card-desktop' }], true);
		return { status: 'merged' };
	});
	const failing = timedRun({ kind: 'page', what: 'DemoPage' }, () => Promise.reject(Error('No')));
	await expect(failing).rejects.toThrow('No');
	await timedRun({ kind: 'page', what: 'Fake', mock: true }, async () => ({ status: 'passed' }));
	const [land, page, ...more] = lines();
	expect(more).toEqual([]);
	expect(land).toMatchObject({ item: 'a1', kind: 'land', what: '#7', units: 2, reused: 1 });
	expect(land).toMatchObject({ result: 'pass' });
	expect(land.slowest[0]).toEqual({ unit: 'card-phone', s: 9 });
	expect(Object.keys(land.stages).slice(0, 2)).toEqual(['tests', 'merge']);
	const sum = Object.values(land.stages as Record<string, number>).reduce((a, b) => a + b, 0);
	expect(Math.abs(sum - land.total_s)).toBeLessThanOrEqual(Math.max(0.03, land.total_s * 0.05));
	expect(page).toMatchObject({ what: 'DemoPage', result: 'stopped', item: null });
});

test('a line that cannot be written does not fail the run', async () => {
	vi.stubEnv('HARNESS_TIMES_FILE', folder);
	const run = timedRun({ kind: 'land', what: '#8' }, async () => ({ status: 'merged' }));
	await expect(run).resolves.toMatchObject({ status: 'merged' });
	expect(console.error).toHaveBeenCalledWith(expect.stringContaining('Timing line not written'));
});
