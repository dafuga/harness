import { clientPlacement, serverPlacement, hostPlacement } from '../src/index';
import { expect, it } from 'vitest';
import { FactoryLineRunner } from '../src/workflows/factory-line/FactoryLineRunner';
import type { FactoryBranchView } from '../src/workflows/factory-line/FactoryLineRunner.types';
import { FakeClock } from './support/factory-line/fakeClock';
import { lineSpec } from './support/factory-line/lineSpec';

it('runs a line in order and passes declared outputs to declared inputs', async () => {
	const calls: string[] = [];
	const spec = lineSpec([
		{ id: 'a', inputs: ['seed'], outputs: ['x'] },
		{ id: 'b', inputs: ['x'], outputs: ['y'], after: ['a'] },
		{ id: 'c', inputs: ['y'], outputs: ['z'], after: ['b'] }
	]);
	const runner = new FactoryLineRunner({
		spec,
		clock: new FakeClock(),
		steps: {
			a: ({ inputs }) => (calls.push('a'), { output: { x: Number(inputs.seed) + 1 } }),
			b: ({ inputs }) => (calls.push('b'), { output: { y: Number(inputs.x) * 10 } }),
			c: ({ inputs }) => (calls.push('c'), { output: { z: `${inputs.y}!` } })
		}
	});
	const result = await runner.start({ runId: 'r1', inputs: { seed: 1 } }).result;
	expect(calls).toEqual(['a', 'b', 'c']);
	expect(result.status).toBe('passed');
	expect(result.data.z).toBe('20!');
	expect(result.receipts.map((r) => `${r.key}:${r.result}`)).toEqual([
		'a:passed',
		'b:passed',
		'c:passed'
	]);
});

it('fans out 5 branches from a step output with never more than 2 at once, then joins', async () => {
	const clock = new FakeClock();
	let running = 0;
	let peak = 0;
	let joined: FactoryBranchView[] = [];
	const spec = lineSpec(
		[
			{ id: 'split', outputs: ['parts'] },
			{ id: 'work', inputs: ['parts'], outputs: ['done'], after: ['split'], parallelGroup: 'g' },
			{ id: 'join', inputs: ['done'], outputs: ['total'] }
		],
		{ groups: [{ id: 'g', fanOut: 'runtime', concurrencyLimit: 2, joinStep: 'join' }] }
	);
	const runner = new FactoryLineRunner({
		spec,
		clock,
		steps: {
			split: () => ({ output: { parts: [1, 2, 3, 4, 5] } }),
			work: async ({ item }) => {
				running += 1;
				peak = Math.max(peak, running);
				await clock.sleep(100);
				running -= 1;
				return { output: { done: Number(item) * 2 } };
			},
			join: ({ inputs, branches }) => {
				joined = branches;
				const done = inputs.done as number[];
				return { output: { total: done.reduce((a, b) => a + b, 0) } };
			}
		}
	});
	const handle = runner.start({ runId: 'fan' });
	await clock.advance(1000);
	const result = await handle.result;
	expect(peak).toBe(2);
	expect(joined.map((b) => b.key)).toEqual(['work#0', 'work#1', 'work#2', 'work#3', 'work#4']);
	expect(result.data.total).toBe(30);
	expect(result.status).toBe('passed');
});

it('stops the line by default: a failed branch cancels running siblings and skips the join', async () => {
	const clock = new FakeClock();
	const aborted: string[] = [];
	const hang =
		(id: string) =>
		async ({ signal }: { signal: AbortSignal }) => {
			signal.addEventListener('abort', () => aborted.push(id));
			await clock.sleep(10_000, signal);
		};
	let joinCalled = false;
	const spec = lineSpec(
		[
			{ id: 'slow1', parallelGroup: 'g' },
			{ id: 'boom', parallelGroup: 'g' },
			{ id: 'slow2', parallelGroup: 'g' },
			{ id: 'join' }
		],
		{ groups: [{ id: 'g', fanOut: 'static', concurrencyLimit: 3, joinStep: 'join' }] }
	);
	const runner = new FactoryLineRunner({
		spec,
		clock,
		steps: {
			slow1: hang('slow1'),
			slow2: hang('slow2'),
			boom: async () => {
				await clock.sleep(5);
				throw new Error('boom failed');
			},
			join: () => void (joinCalled = true)
		}
	});
	const handle = runner.start({ runId: 'stop' });
	await clock.advance(50);
	const result = await handle.result;
	expect(result.status).toBe('failed');
	expect(result.error).toContain('boom failed');
	expect(aborted.sort()).toEqual(['slow1', 'slow2']);
	expect(joinCalled).toBe(false);
	const byKey = Object.fromEntries(result.receipts.map((r) => [r.key, r.result]));
	expect(byKey).toMatchObject({ boom: 'failed', slow1: 'cancelled', slow2: 'cancelled' });
});

it('continue hands the join a branch marked failed and the line goes on', async () => {
	let joined: FactoryBranchView[] = [];
	const spec = lineSpec(
		[
			{ id: 'good', outputs: ['g'], parallelGroup: 'p' },
			{ id: 'bad', outputs: ['b'], parallelGroup: 'p', failurePolicy: 'continue' },
			{ id: 'join', inputs: ['g'], outputs: ['seen'] }
		],
		{ groups: [{ id: 'p', fanOut: 'static', concurrencyLimit: 2, joinStep: 'join' }] }
	);
	const runner = new FactoryLineRunner({
		spec,
		clock: new FakeClock(),
		steps: {
			good: () => ({ output: { g: 'ok' } }),
			bad: () => {
				throw new Error('bad branch');
			},
			join: ({ branches, inputs }) => {
				joined = branches;
				return { output: { seen: inputs.g } };
			}
		}
	});
	const result = await runner.start({ runId: 'cont' }).result;
	expect(result.status).toBe('passed');
	expect(result.data.seen).toBe('ok');
	const bad = joined.find((b) => b.stepId === 'bad');
	expect(bad).toMatchObject({ status: 'failed', error: 'bad branch' });
	expect(joined.find((b) => b.stepId === 'good')?.status).toBe('passed');
});

it.each(['client', 'server', 'host:other'] as const)(
	'rejects unwired %s before starting',
	(placement) => {
		const spec = lineSpec([{ id: 'a', placement }]);
		expect(() => new FactoryLineRunner({ spec, steps: { a: () => {} }, placements: [] })).toThrow(
			`no adapter for "${placement}"`
		);
	}
);

it('binds one server object per call across steps and concurrent runs', async () => {
	const spec = lineSpec([{ id: 'a' }, { id: 'b', after: ['a'], outputs: ['value'] }]);
	const server = serverPlacement((key) => {
		let count = 0;
		return () => ({ output: { value: key + ++count } });
	});
	const runner = new FactoryLineRunner({ spec, steps: {}, placements: [server] });
	const results = await Promise.all(['x', 'y'].map((runId) => runner.start({ runId }).result));
	expect(results.map((result) => result.data.value)).toEqual(['x2', 'y2']);
});

it('routes client output to leased SSH and accounts for its receipt without local dispatch', async () => {
	const events: string[] = [];
	const spec = lineSpec([
		{ id: 'a', placement: 'client', outputs: ['x'] },
		{
			id: 'b',
			placement: 'host:worker',
			placementDetails: { mode: 'docker' },
			after: ['a'],
			inputs: ['x'],
			outputs: ['y']
		}
	]);
	const host = hostPlacement('worker', {
		async withLease(name, _signal, work) {
			events.push(name);
			try {
				return await work();
			} finally {
				events.push('released');
			}
		},
		async ssh(name, call, signal) {
			events.push(name + ':' + call.mode);
			expect(signal.aborted).toBe(false);
			expect(call).not.toHaveProperty('actions');
			const { runId, branchKey, attempt, inputs } = structuredClone(call);
			return {
				runId,
				branchKey,
				attempt,
				result: 'passed',
				output: { y: Number(inputs.x) + 1 },
				costUsd: 1
			};
		}
	});
	const client = clientPlacement(() => ({ output: { x: 5 } }));
	const runner = new FactoryLineRunner({
		spec,
		steps: {
			b: () => {
				throw Error('local');
			}
		},
		placements: [host, client]
	});
	const result = await runner.start({ runId: 'one' }).result;
	expect(events).toEqual(['worker', 'worker:docker', 'released']);
	expect(result.receipts[1]).toMatchObject({ result: 'passed', output: { y: 6 } });
	expect(result.spentUsd).toBe(1);
});

it('rejects a foreign SSH receipt instead of publishing its output', async () => {
	const spec = lineSpec([{ id: 'a', placement: 'host:worker' }]);
	const host = hostPlacement('worker', {
		withLease: (_, _signal, work) => work(),
		ssh: async () => ({
			runId: 'other',
			branchKey: 'a',
			attempt: 1,
			result: 'passed',
			output: { x: 1 },
			costUsd: 0
		})
	});
	const runner = new FactoryLineRunner({ spec, steps: {}, placements: [host] });
	const result = await runner.start({ runId: 'one' }).result;
	expect(result.status).toBe('failed');
	expect(result.error).toMatch(/receipt/);
});
