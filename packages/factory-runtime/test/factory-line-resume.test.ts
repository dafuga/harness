import { clientPlacement, hostPlacement } from '../src/index';
import { expect, it } from 'vitest';
import { FactoryLineRunner } from '../src/workflows/factory-line/FactoryLineRunner';
import { MemoryFactoryReceiptStore } from '../src/workflows/factory-line/MemoryFactoryReceiptStore';
import type { FactoryStepImplementation } from '../src/workflows/factory-line/FactoryLineRunner.types';
import { FakeClock } from './support/factory-line/fakeClock';
import { flush, lineSpec } from './support/factory-line/lineSpec';

it('accepts two events in reverse order of the steps that wait for them', async () => {
	const spec = lineSpec([
		{ id: 'first', outputs: ['a'] },
		{ id: 'second', outputs: ['b'], after: ['first'] }
	]);
	const runner = new FactoryLineRunner({
		spec,
		clock: new FakeClock(),
		steps: {
			first: async ({ waitForEvent }) => ({ output: { a: await waitForEvent('answered') } }),
			second: async ({ waitForEvent }) => ({ output: { b: await waitForEvent('hungUp') } })
		}
	});
	const handle = runner.start({ runId: 'events' });
	handle.deliver('hungUp', 'bye');
	await flush();
	handle.deliver('answered', 'hello');
	const result = await handle.result;
	expect(result.status).toBe('passed');
	expect(result.data).toMatchObject({ a: 'hello', b: 'bye' });
});

it('resumes a killed run from its receipts without calling finished steps again', async () => {
	const ids = ['s1', 's2', 's3', 's4', 's5'];
	const spec = lineSpec(
		ids.map((id, i) => ({
			id,
			inputs: i === 0 ? ['seed'] : [`v${i}`],
			outputs: [`v${i + 1}`],
			after: i === 0 ? [] : [ids[i - 1]]
		}))
	);
	const receipts = new MemoryFactoryReceiptStore();
	const calls: Record<string, number> = {};
	const makeSteps = (hangAt?: string) =>
		Object.fromEntries(
			ids.map((id, i) => {
				const impl: FactoryStepImplementation = ({ inputs, signal }) => {
					calls[id] = (calls[id] ?? 0) + 1;
					if (id === hangAt)
						return new Promise((_, reject) => signal.addEventListener('abort', reject));
					const prior = i === 0 ? Number(inputs.seed) : Number(inputs[`v${i}`]);
					return { output: { [`v${i + 1}`]: prior + 1 }, costUsd: 0.1 };
				};
				return [id, impl];
			})
		);

	const first = new FactoryLineRunner({
		spec,
		receipts,
		clock: new FakeClock(),
		steps: makeSteps('s4')
	});
	const killed = first.start({ runId: 'run-7', inputs: { seed: 0 } });
	await flush();
	expect((await receipts.read('run-7')).map((r) => r.key)).toEqual(['s1', 's2', 's3']);
	killed.cancel('killed');
	expect((await killed.result).status).toBe('cancelled');

	const second = new FactoryLineRunner({
		spec,
		receipts,
		clock: new FakeClock(),
		steps: makeSteps()
	});
	const result = await second.start({ runId: 'run-7', inputs: { seed: 0 } }).result;
	expect(result.status).toBe('passed');
	expect(result.data.v5).toBe(5);
	expect(calls).toEqual({ s1: 1, s2: 1, s3: 1, s4: 2, s5: 1 });
	expect(result.spentUsd).toBeCloseTo(0.5);
});

it('reruns a finished step when its inputs changed since its receipt', async () => {
	const spec = lineSpec([{ id: 'only', inputs: ['seed'], outputs: ['out'] }]);
	const receipts = new MemoryFactoryReceiptStore();
	let calls = 0;
	const steps = { only: () => ({ output: { out: (calls += 1) } }) };
	await new FactoryLineRunner({ spec, receipts, steps }).start({
		runId: 'r',
		inputs: { seed: 1 }
	}).result;
	const again = await new FactoryLineRunner({ spec, receipts, steps }).start({
		runId: 'r',
		inputs: { seed: 2 }
	}).result;
	expect(calls).toBe(2);
	expect(again.data.out).toBe(2);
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
			const { runId, branchKey, attempt, inputs } = globalThis.structuredClone(call);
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

it('charges failed native host work and withholds its output', async () => {
	const spec = lineSpec([{ id: 'a', placement: 'host:worker', outputs: ['x'] }]);
	const host = hostPlacement('worker', {
		withLease: (_host, _signal, work) => work(),
		async ssh(_host, { runId, branchKey, attempt, mode }) {
			expect(mode).toBe('native');
			return {
				runId,
				branchKey,
				attempt,
				result: 'failed',
				error: 'remote failure',
				costUsd: 2,
				output: { x: 1 }
			};
		}
	});
	const runner = new FactoryLineRunner({ spec, steps: {}, placements: [host] });
	const result = await runner.start({ runId: 'one' }).result;
	expect(result).toMatchObject({ status: 'failed', error: 'remote failure', spentUsd: 2 });
	expect(result.receipts[0]).toMatchObject({ costUsd: 2, output: {} });
});
