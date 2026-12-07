import { describe, expect, test, vi } from 'vitest';
import { runPartLadder } from '../../../src/commands/development-tooling/build-command/buildPartLadder';
import type { TaskBuildStage } from '../../../src/commands/development-tooling/build-command/buildTask.types';
import { taskBuildSchema } from '../../../src/commands/development-tooling/build-command/buildTaskSchema';
import { taskBuildPorts } from '../../../src/commands/development-tooling/build-command/buildTaskPorts';
import { coderOptions } from '../../../src/commands/development-tooling/build-command/liveTaskBuild';
import { ModuleTaskWorkerService } from '../../../src/services/agents-providers/ModuleTaskWorkerService';
import {
	checkFailed,
	judge,
	pillReceipt,
	pillRounds,
	rowsFailed,
	setup,
	sonnet
} from './buildPartLadderFixture';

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

const failed = { ...checkFailed, checkPassed: false, turns: 2 };

describe('the coder of a round (#1371)', () => {
	test('round 3 is written by Sonnet after Haiku failed two rounds on real rows', async () => {
		// The Sonnet round first loses the network: it is asked again, and its cost is the build's.
		const lost = { ...failed, error: 'fetch failed', turns: 0, costUsd: 0 };
		const third = [lost, { turns: 1, costUsd: 1.2 }];
		const { fake, coders, result, pill, wrote } = await pillRounds(
			(run) => third[run - 3] ?? failed
		);
		expect(coders).toEqual(['default', 'default', sonnet, sonnet]);
		expect(wrote).toEqual([...Array(2).fill('claude-haiku-5-5'), ...Array(2).fill(sonnet.model)]);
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

const stage = (stage: TaskBuildStage['stage'], more: Partial<TaskBuildStage>): TaskBuildStage => ({
	...{ stage, actor: 'harness part tester', result: 'fail', detail: '', minutes: 1, costUsd: 0 },
	...more
});
/** One round a receipt holds: the worker's row on its step, then the tester's row when it judged. */
const round = (step: 1 | 2, code: Partial<TaskBuildStage>, tester?: Partial<TaskBuildStage>) => [
	stage('code', {
		...{ actor: 'claude-haiku-5-5', cause: 'code', turns: 2, costUsd: 0.5 },
		...{ step: `haiku-write-${step}`, detail: `worker failed: ${checkFailed.error}`, ...code }
	}),
	...(tester ? [stage('tester', { cause: 'code', ...tester })] : [])
];
const verdict = (said: string) => ({ detail: `judge ${judge.hash}: ${said}` });
const waited = {
	...{ detail: 'worker blocked: waiting for resources (CPU and memory reservations)' },
	...{ cause: 'infra' as const, turns: 0, costUsd: 0 }
};
const atLimit = { detail: 'worker failed: stopped at the 17 min part limit', turns: 1 };
const unstyled =
	'shared-1.png expected the picture of the part as the design crop draws it; seen an unstyled picture: the stylesheet is missing';
const unread =
	"the design's look could not be read for 1 of this part's design elements (e7); a plan/contract defect the worker cannot fix: re-plan the page";
const broke = { ...verdict(rowsFailed), actor: 'harness change check', cause: 'compat' as const };

describe('the rounds that count towards the Sonnet round (#1371)', () => {
	test.each<[string, unknown, TaskBuildStage[], { model?: string; codeModel?: string }?]>([
		['failed on real rows at the part limit', sonnet, round(2, atLimit, verdict(rowsFailed))],
		[
			'failed on real rows in the dark theme',
			sonnet,
			round(2, {}, verdict(`In the dark theme: ${rowsFailed}`))
		],
		['only waited at the gate', 'default', round(2, waited)],
		['hit the part limit before any code was judged', 'default', round(2, atLimit)],
		['left no verdict', 'default', round(2, {}, verdict('no verdict: the tester did not run'))],
		['met a tester or environment fault', 'default', round(2, {}, verdict(unstyled))],
		['met a contract fault', 'default', round(2, {}, verdict(unread))],
		['broke a user', 'default', round(2, {}, broke)],
		[
			'ended on a contract row',
			'default',
			round(2, {}, { ...verdict(rowsFailed), cause: 'contract' })
		],
		['had a named coder', 'default', round(2, {}, verdict(rowsFailed)), { model: 'haiku:max' }],
		['had another coder', 'default', round(2, {}, verdict(rowsFailed)), { codeModel: 'opus' }]
	])(
		'a second round that %s gives the next round to %j',
		async (_name, coder, second, build = {}) => {
			const receipt = pillReceipt();
			Object.assign(receipt.taskBuild!, build.model ? coderOptions(build) : build);
			const queued = stage('contracts', { actor: 'harness task add', result: 'pass' });
			// Round 1 failed on real rows, as SegmentedControl did in build 1ye21rp7gq.
			receipt.taskBuild!.parts[0].stages = [
				queued,
				...round(1, {}, verdict(rowsFailed)),
				...second
			];
			// A receipt is read back through its schema: a continue never replaces a named coder either.
			Object.assign(receipt, { taskBuild: taskBuildSchema.parse(receipt.taskBuild) });
			expect((await pillRounds(() => ({ turns: 1 }), receipt)).coders[0]).toEqual(coder);
		}
	);
});
