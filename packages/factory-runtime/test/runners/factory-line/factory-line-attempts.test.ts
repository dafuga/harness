import { describe, expect, it } from 'vitest';
import { FactoryLineRunner } from '../../../src/runners/factory-line/FactoryLineRunner';
import type { FactoryGuardRequest } from '../../../src/runners/factory-line/FactoryLineRunner.types';
import { FakeClock } from './fakeClock';
import { aiStep, lineSpec } from './lineSpec';

describe('FactoryLineRunner attempts, timeouts, spend and guard', () => {
	it('retry:2 runs the step 3 times, then fails the line', async () => {
		let calls = 0;
		const spec = lineSpec([{ id: 'flaky', failurePolicy: 'retry:2' }]);
		const runner = new FactoryLineRunner({
			spec,
			clock: new FakeClock(),
			steps: {
				flaky: () => {
					calls += 1;
					throw new Error(`try ${calls} failed`);
				}
			}
		});
		const result = await runner.start({ runId: 'retry' }).result;
		expect(calls).toBe(3);
		expect(result.status).toBe('failed');
		expect(result.receipts[0]).toMatchObject({ key: 'flaky', attempts: 3, result: 'failed' });
		expect(result.error).toContain('try 3 failed');
	});

	it('fails a step that runs past its timeout and aborts its signal', async () => {
		const clock = new FakeClock();
		let abortedAt = -1;
		const spec = lineSpec([aiStep('think', 1000)]);
		const runner = new FactoryLineRunner({
			spec,
			clock,
			steps: {
				think: ({ signal }) =>
					new Promise(() => {
						signal.addEventListener('abort', () => (abortedAt = clock.now()));
					})
			}
		});
		const handle = runner.start({ runId: 'slow' });
		await clock.advance(999);
		expect(abortedAt).toBe(-1);
		await clock.advance(1);
		const result = await handle.result;
		expect(abortedAt).toBe(1000);
		expect(result.status).toBe('failed');
		expect(result.error).toMatch(/timed out after 1000 ms/);
		expect(result.receipts[0]).toMatchObject({ result: 'failed', durationMs: 1000 });
	});

	it('repeats a step through its bounded fix loop with the exit check feedback', async () => {
		const seen: Array<string | undefined> = [];
		const spec = lineSpec([
			{ id: 'draw', outputs: ['picture'], fixLoop: { maxRounds: 2, exitCheck: 'looksRight' } }
		]);
		const runner = new FactoryLineRunner({
			spec,
			clock: new FakeClock(),
			checks: { looksRight: (out) => (out.picture === 'fixed' ? true : 'colours are off') },
			steps: {
				draw: ({ feedback, round }) => {
					seen.push(feedback);
					return { output: { picture: round === 1 ? 'first' : 'fixed' } };
				}
			}
		});
		const result = await runner.start({ runId: 'fix' }).result;
		expect(seen).toEqual([undefined, 'colours are off']);
		expect(result.data.picture).toBe('fixed');
		expect(result.status).toBe('passed');
	});

	it('refuses a spend reservation once the factory budget is used up, without calling the step', async () => {
		let secondCalled = false;
		const spec = lineSpec([aiStep('one', 5000), aiStep('two', 5000, { id: 'two', after: ['one'] })], {
			maxRunUsd: 1,
			reserveUsd: 0.6
		});
		const runner = new FactoryLineRunner({
			spec,
			clock: new FakeClock(),
			steps: {
				one: () => ({ costUsd: 0.6 }),
				two: () => void (secondCalled = true)
			}
		});
		const result = await runner.start({ runId: 'spend' }).result;
		expect(secondCalled).toBe(false);
		expect(result.status).toBe('failed');
		expect(result.error).toMatch(/budget/i);
		expect(result.spentUsd).toBeCloseTo(0.6);
		expect(result.receipts.find((r) => r.key === 'one')?.costUsd).toBeCloseTo(0.6);
	});

	it('sends every step attempt through the guard hook and hands its actions to the step', async () => {
		const requests: FactoryGuardRequest[] = [];
		let handed: unknown;
		const spec = lineSpec([{ id: 'a' }, { id: 'b', after: ['a'] }]);
		const runner = new FactoryLineRunner({
			spec,
			clock: new FakeClock(),
			guard: {
				enter: (request) => {
					requests.push(request);
					if (request.step.id === 'b') return { allowed: false, reason: 'no grant for b' };
					return { allowed: true, actions: { sms: 'adapter' } };
				}
			},
			steps: { a: ({ actions }) => void (handed = actions), b: () => undefined }
		});
		const result = await runner.start({ runId: 'guard' }).result;
		expect(requests.map((r) => `${r.factory}/${r.branchKey}/${r.attempt}`)).toEqual([
			'TestLine/a/1',
			'TestLine/b/1'
		]);
		expect(handed).toEqual({ sms: 'adapter' });
		expect(result.status).toBe('failed');
		expect(result.error).toContain('no grant for b');
	});
});
