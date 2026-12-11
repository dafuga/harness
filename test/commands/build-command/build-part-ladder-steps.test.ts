import { describe, expect, test, vi } from 'vitest';
import { runPartLadder } from '../../../src/commands/development-tooling/build-command/buildPartLadder';
import { stepsLeft } from '../../../src/commands/development-tooling/build-command/buildPartSteps';
import type { TaskBuildStage } from '../../../src/commands/development-tooling/build-command/buildTask.types';
import { taskBuildSchema } from '../../../src/commands/development-tooling/build-command/buildTaskSchema';
import { taskBuildPorts } from '../../../src/commands/development-tooling/build-command/buildTaskPorts';
import { coderOptions } from '../../../src/commands/development-tooling/build-command/liveTaskBuild';
import { ModuleTaskWorkerService } from '../../../src/services/agents-providers/ModuleTaskWorkerService';
import {
	afterStop,
	checkFailed,
	ended,
	faults,
	keptAs,
	listStops,
	pillReceipt,
	pillRounds,
	round,
	rowsFailed,
	setup,
	sonnet,
	stage,
	stops,
	toolbarFirst,
	toolbarRounds,
	verdict
} from './buildPartLadderFixture';

describe('the ladder in the part build', () => {
	test.each(keptAs)('two steps kept as %s leave the third (#1443)', async (_, kept) => {
		const tested = { passed: false, detail: 'row e9 missing' };
		const { receipt, part, calls, ports } = setup({ shortlist: [], runTester: async () => tested });
		part.stages.push(...kept([...round(1, {}), ...round(2, {})]));
		// A receipt is read back through its schema: it takes a step by its name of before or of now.
		expect(stepsLeft(taskBuildSchema.parse(receipt.taskBuild).parts[0])).toBe(1);
		await runPartLadder(part, ports);
		expect(calls.map((c) => c.step)).toEqual(['write-3']);
		expect(part.stages.at(-1)).toMatchObject({ cause: 'contract', step: 'write-3' });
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
		expect(hooked.calls.map((c) => c.step)).toEqual(['write-1']);
		const judged = setup({
			shortlist: [],
			runTester: async () => ({ passed: false, detail: 'compat', stop: true, cause: 'compat' })
		});
		expect(await runPartLadder(judged.part, judged.ports)).toBe(false);
		expect(judged.calls.map((c) => c.step)).toEqual(['write-1']);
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

const failed = { ...checkFailed, checkPassed: false, turns: 2 };

describe('the coder of a round (#1371)', () => {
	test('round 3 is written by Sonnet after Haiku failed two rounds on real rows', async () => {
		// The Sonnet round first loses the network: it is asked again, and its cost is the build's.
		const lost = { ...failed, error: 'fetch failed', turns: 0, costUsd: 0 };
		const third = [lost, { turns: 1, costUsd: 1.2 }];
		const { fake, coders, result, pill, wrote, steps } = await pillRounds(
			(run) => third[run - 3] ?? failed
		);
		expect(coders).toEqual(['default', 'default', sonnet, sonnet]);
		expect(wrote).toEqual([...Array(2).fill('claude-haiku-5-5'), ...Array(2).fill(sonnet.model)]);
		// A step names the round, never a model: the rounds Sonnet wrote are no Haiku steps (#1443).
		expect(steps.slice(2).join()).not.toContain('haiku');
		expect(steps).toEqual(['write-1', 'write-2', 'write-3', 'write-3']);
		expect(pill.stages.at(-1)).toMatchObject({ stage: 'tester', result: 'pass' });
		// The part keeps its one task: Sonnet's round is the same task run again.
		expect(fake.added.map((task) => [task.id, task.model])).toEqual([
			['build-zv81my49pj-pill', 'claude-haiku-5-5']
		]);
		expect(fake.notes.join('\n')).toContain(
			'Pill | claude-haiku-5-5 x2, claude-sonnet-5-5 | tester pass'
		);
		expect(result.costUsd).toBeCloseTo(2.2);
	});

	test('the live worker port hands the coder of the round to the worker service', async () => {
		const asked: unknown[] = [];
		const once = vi.spyOn(ModuleTaskWorkerService.prototype, 'once');
		once.mockImplementation(function (this: unknown) {
			const { options } = this as { options: { checkRounds?: number; coder?: unknown } };
			asked.push([options.checkRounds, options.coder ?? 'default']);
			return Promise.resolve({ status: 'idle' as const });
		});
		const { work } = taskBuildPorts('.', 'zv81my49pj');
		const round = { turns: 2, coder: sonnet } as unknown as number;
		try {
			await work('build-zv81my49pj', 'hub.Pill', [], 2);
			await work('build-zv81my49pj', 'hub.Pill', [], round);
		} finally {
			once.mockRestore();
		}
		expect(asked).toEqual([
			[2, 'default'],
			[2, sonnet]
		]);
	});

	test('the Sonnet round reserves its spend like any round: a spent budget refuses it', async () => {
		const receipt = Object.assign(pillReceipt(), { budgetUsd: 1.2 });
		const { coders, pill } = await pillRounds(() => failed, receipt);
		expect(coders).toEqual(['default', 'default']);
		expect(pill.stages.at(-1)).toMatchObject({ actor: 'budget', cause: 'budget', costUsd: 0 });
	});

	test('a part that passes in round 1 or 2 never calls Sonnet', async () => {
		expect((await pillRounds(() => ({ turns: 1 }))).coders).toEqual(['default']);
		const second = await pillRounds((run) => (run === 1 ? failed : { turns: 1 }));
		expect(second.coders).toEqual(['default', 'default']);
		expect(second.wrote).toEqual(['claude-haiku-5-5', 'claude-haiku-5-5']);
	});
});

const { waited, stopped, atLimit } = ended;
const real = verdict(rowsFailed);
const dark = verdict(`In the dark theme: ${rowsFailed}`);
const named = { model: 'haiku:max' };
const unstyled = verdict(faults.unstyled);
const broke = { ...real, actor: 'harness change check', cause: 'compat' as const };
const sonnetPassed = [{ actor: sonnet.model }, { stage: 'tester', result: 'pass' }];

describe('the rounds that count towards the Sonnet round (#1371, #1402, #1413, #1425)', () => {
	test.each(stops)('Sonnet writes round 2 after one %s-limit stop', async (_, worked, said) => {
		const worker = (run: number) => (run < 2 ? worked : { turns: 1 });
		const { fake, coders, pill } = await pillRounds(worker);
		expect(coders).toEqual(['default', sonnet]);
		// The stopped round is kept as it was: nothing judged, the same cause and words.
		const row = { actor: 'claude-haiku-5-5', cause: 'code', turns: 1, detail: said };
		expect(pill.stages.slice(1)).toMatchObject([row, ...sonnetPassed]);
		expect(fake.notes.join('\n')).toContain('Pill | claude-haiku-5-5, claude-sonnet-5-5 | tester');
	});

	test.each<[string, unknown, TaskBuildStage[], { model?: string; codeModel?: string }?]>([
		// One round stopped at a limit gives the next to Sonnet, judged afterwards or not (#1425).
		['is still to come after a call-limit stop (k4fn2r6t9p)', sonnet, listStops.call],
		['is still to come after a part-limit stop (khz1abxk0r)', sonnet, listStops.part],
		['is still to come after a stop judged on real rows (k4fn2r6t9p)', sonnet, toolbarFirst],
		['is still to come after a full round failed on real rows', 'default', round(1, {}, real)],
		['is still to come after a stop and a tester fault', 'default', round(1, stopped, unstyled)],
		['was stopped at the call limit with nothing judged', sonnet, round(2, stopped)],
		['was stopped at the call limit, as the first was', sonnet, afterStop(round(2, stopped))],
		['failed on real rows after a stopped round', sonnet, afterStop(round(2, {}, real))],
		['only waited at the gate after a stopped round', sonnet, afterStop(round(2, waited))],
		['was stopped, with a named coder', 'default', afterStop(round(2, stopped)), named],
		['printed nothing and was run again free', 'default', round(2, ended.quiet)],
		['was refused for quota', 'default', round(2, ended.quota)],
		['was refused by the provider', 'default', round(2, ended.refused)],
		['was stopped on a free retry', 'default', round(2, ended.stoppedFree)],
		['was stopped after a tester fault', 'default', round(2, stopped, unstyled)],
		['failed on real rows at the part limit', sonnet, round(2, atLimit, real)],
		['failed on real rows in the dark theme', sonnet, round(2, {}, dark)],
		['only waited at the gate', 'default', round(2, waited)],
		['hit the part limit unjudged, as the judged first did (k4fn2r6t9p)', sonnet, toolbarRounds],
		['hit the part limit after a stopped round', sonnet, afterStop(round(2, atLimit))],
		['hit the part limit with no turn taken', 'default', round(2, ended.atLimitIdle)],
		['hit the part limit after a tester fault', 'default', round(2, atLimit, unstyled)],
		['left no verdict', 'default', round(2, {}, verdict('no verdict: the tester did not run'))],
		['met a tester or environment fault', 'default', round(2, {}, unstyled)],
		['met a contract fault', 'default', round(2, {}, verdict(faults.unread))],
		['broke a user', 'default', round(2, {}, broke)],
		['ended on a contract row', 'default', round(2, {}, { ...real, cause: 'contract' })],
		['had a named coder', 'default', round(2, {}, real), named],
		['had another coder', 'default', round(2, {}, real), { codeModel: 'opus' }]
	])(
		'a second round that %s gives the next round to %j',
		async (_name, coder, rounds, build = {}) => {
			const receipt = pillReceipt();
			Object.assign(receipt.taskBuild!, build.model ? coderOptions(build) : build);
			const queued = stage('contracts', { actor: 'harness task add', result: 'pass' });
			// Unless the rows hold it, round 1 failed on real rows, as SegmentedControl did in 1ye21rp7gq.
			const first = rounds[0]?.step === 'haiku-write-1' ? [] : round(1, {}, real);
			receipt.taskBuild!.parts[0].stages = [queued, ...first, ...rounds];
			// A receipt is read back through its schema: a continue never replaces a named coder either.
			Object.assign(receipt, { taskBuild: taskBuildSchema.parse(receipt.taskBuild) });
			const { coders, steps } = await pillRounds(() => ({ turns: 1 }), receipt);
			expect(coders[0]).toEqual(coder);
			// The round a continue writes is kept under the new name of the next step left (#1443).
			expect(steps.at(-1)).toMatch(/^write-[23]$/);
		}
	);
});
