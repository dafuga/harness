import { describe, expect, test } from 'vitest';
import { runPartLadder } from '../../../src/commands/development-tooling/build-command/buildPartLadder';
import { setup } from './buildPartLadderFixture';

describe('the ladder in the part build', () => {
	test('steps a part spent in an earlier build are not run again', async () => {
		const { part, calls, ports } = setup({
			shortlist: [],
			runTester: async () => ({ passed: false, detail: 'row e9 missing' })
		});
		part.stages.push({
			stage: 'code',
			actor: 'claude-haiku-5-5',
			result: 'fail',
			detail: 'worker committed x',
			minutes: 1,
			costUsd: 0.1,
			turns: 2,
			step: 'haiku-write-1'
		});
		await runPartLadder(part, ports);
		expect(calls.map((c) => c.step)).toEqual(['haiku-write-2', 'haiku-write-3']);
		expect(part.stages.at(-1)).toMatchObject({ stage: 'tester', cause: 'contract' });
	});

	test('a named cause and the turns of a worker are recorded on its code row', async () => {
		const { part, ports } = setup({
			shortlist: [],
			runStep: async () => ({
				status: 'failed',
				error: 'Invalid API key',
				costUsd: 0,
				checkPassed: false,
				cause: 'auth'
			}),
			failed: async () => 'stop'
		});
		expect(await runPartLadder(part, ports)).toBe(false);
		expect(part.stages).toMatchObject([{ stage: 'code', result: 'fail', cause: 'auth', turns: 0 }]);
	});
});

describe('the ladder stops where the build says so', () => {
	test('a failed-worker hook or a stopping tester ends the climb at that step', async () => {
		const hooked = setup({ shortlist: [], failed: async () => 'stop' });
		hooked.ports.runStep = async (call) => {
			hooked.calls.push(call);
			return { status: 'failed', error: 'check failed', costUsd: 0.1, checkPassed: false };
		};
		expect(await runPartLadder(hooked.part, hooked.ports)).toBe(false);
		expect(hooked.calls.map((c) => c.step)).toEqual(['haiku-write-1']);
		const judged = setup({
			shortlist: [],
			runTester: async () => ({ passed: false, detail: 'compat', stop: true, cause: 'compat' })
		});
		expect(await runPartLadder(judged.part, judged.ports)).toBe(false);
		expect(judged.calls.map((c) => c.step)).toEqual(['haiku-write-1']);
		expect(judged.part.stages.at(-1)).toMatchObject({ stage: 'tester', cause: 'compat' });
	});

	test('the spend is released only after the attempt is on the receipt', async () => {
		const order: string[] = [];
		const { part, ports } = setup({
			shortlist: [],
			release: () => void order.push('release'),
			record: async (row) => void order.push(`record ${row.stage}`)
		});
		await runPartLadder(part, ports);
		expect(order).toEqual(['record code', 'release', 'record tester']);
	});
});
