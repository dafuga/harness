import { setImmediate as turn } from 'node:timers/promises';
import { expect, it, test, vi } from 'vitest';
import { runWaves } from '../src/workflows/factory-line/modules/runWaves';
import type {
	RunWavesInput,
	WaveRunReply
} from '../src/workflows/factory-line/modules/runWaves.types';

const settings = { atOnce: 2, onFailure: 'finish-wave' as const, waitForSlotsMs: 2500 };
/** Items end only when the test says so. */
function rig(more: Partial<RunWavesInput> = {}) {
	const log: string[] = [];
	const end = new Map<string, (reply?: WaveRunReply) => void>();
	const upstream: Record<string, unknown> = {};
	const input: RunWavesInput = {
		waves: [['a', 'b', 'c'], ['d']],
		slots: () => 9,
		run: (id, context) => {
			log.push(`start ${id}`);
			upstream[id] = context.upstream;
			return new Promise((resolve) =>
				end.set(id, (reply = { status: 'passed', output: `out-${id}` }) => resolve(reply))
			);
		},
		save: ({ id }) => void log.push(`save ${id}`),
		wait: async () => undefined,
		...more
	};
	const settle = async (id: string, reply?: WaveRunReply) => {
		await vi.waitFor(() => expect(end.has(id)).toBe(true));
		end.get(id)!(reply);
		await turn();
	};
	return { input, log, upstream, settle };
}
const bad: WaveRunReply = { status: 'failed', reason: 'Row 1' };

it('never runs more than allowed at once and never starts a later wave early', async () => {
	const { input, log, upstream, settle } = rig();
	const done = runWaves(settings)(input);
	await settle('b');
	expect(log).toEqual(['start a', 'start b', 'save b', 'start c']);
	await settle('c');
	expect(log).not.toContain('start d');
	await settle('a');
	await settle('d');
	const { results, ...rest } = await done;
	expect(log.slice(-4)).toEqual(['save c', 'save a', 'start d', 'save d']);
	expect(results.map(({ id, status, wave }) => [id, status, wave])).toEqual([
		['a', 'passed', 0],
		['b', 'passed', 0],
		['c', 'passed', 0],
		['d', 'passed', 1]
	]);
	expect(rest).toEqual({ notStarted: [] });
	expect(upstream).toEqual({ a: {}, b: {}, c: {}, d: { a: 'out-a', b: 'out-b', c: 'out-c' } });
});

test.each([
	['finish-wave' as const, ['start a', 'start b', 'save a', 'start c', 'save b', 'save c'], ['d']],
	['stop-now' as const, ['start a', 'start b', 'save a', 'save b'], ['c', 'd']]
])('after a failure: %s', async (onFailure, expected, notStarted) => {
	const { input, log, settle } = rig();
	const done = runWaves({ ...settings, onFailure })(input);
	await settle('a', bad);
	await settle('b');
	if (onFailure === 'finish-wave') await settle('c');
	const outcome = await done;
	expect(log).toEqual(expected);
	expect(outcome).toMatchObject({ notStarted, stoppedBy: 'failure' });
	expect(outcome.results[0]).toMatchObject({ id: 'a', status: 'failed', reason: 'Row 1' });
});

it('an error thrown by an item is its failure', async () => {
	const { input } = rig({ waves: [['a']], run: () => Promise.reject(new Error('No money left')) });
	expect(await runWaves(settings)(input)).toMatchObject({
		results: [{ status: 'failed', reason: 'No money left' }],
		stoppedBy: 'failure'
	});
});

it('an item that could not be saved is not finished, and nothing more starts', async () => {
	const { input, settle } = rig({ save: () => Promise.reject(new Error('Disk full')) });
	const done = runWaves({ ...settings, atOnce: 1 })(input);
	await settle('a');
	expect(await done).toMatchObject({
		results: [{ id: 'a', status: 'failed', reason: 'Not saved: Disk full' }],
		notStarted: ['b', 'c', 'd'],
		stoppedBy: 'save-failed'
	});
});

it('waits for a slot, then gives up', async () => {
	const wait = vi.fn(async () => undefined);
	const late = rig({ waves: [['a']], wait, slots: vi.fn(() => 1).mockReturnValueOnce(0) });
	const done = runWaves(settings)(late.input);
	await late.settle('a');
	expect(await done).toMatchObject({ results: [{ status: 'passed' }] });
	expect(wait.mock.calls).toEqual([[1000]]);
	wait.mockClear();
	const never = rig({
		wait,
		slots: () => {
			throw new Error('unknown');
		}
	});
	expect(await runWaves(settings)(never.input)).toEqual({
		results: [],
		notStarted: ['a', 'b', 'c', 'd'],
		stoppedBy: 'no-slots'
	});
	expect(wait.mock.calls).toEqual([[1000], [1000], [500]]);
});

it('a cancelled run starts nothing new and lets the running item end', async () => {
	const stop = new AbortController();
	const { input, settle } = rig({ signal: stop.signal });
	const done = runWaves({ ...settings, atOnce: 1 })(input);
	stop.abort();
	await settle('a');
	expect(await done).toMatchObject({
		results: [{ id: 'a', status: 'passed' }],
		notStarted: ['b', 'c', 'd'],
		stoppedBy: 'cancelled'
	});
});

it('refuses bad settings and an item that stands in two waves', async () => {
	for (const value of [{ ...settings, atOnce: 13 }, { ...settings, atOnce: 0 }, { atOnce: 1 }])
		expect(() => runWaves(value as never)).toThrow('Invalid run-waves settings');
	const { input } = rig({ waves: [['a'], ['a']] });
	await expect(runWaves(settings)(input)).rejects.toThrow('more than one wave');
});
