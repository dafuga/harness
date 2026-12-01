// @harness-uid u_h2cj5iwl23
import { appendFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { appendEvent } from './pipelineArtifacts';
import { hiddenTests } from './stepAcceptance';
import { author } from './stepAuthor';
import { dependencyContext } from './stepContext';
import { loadFrozen, runFrozen } from './stepFrozen';
import type { Implemented, Work } from './stepImplement.types';
import { contractPrompt, judgeRows, repairText } from './stepImplementPrompts';
import type { ContractDetails, ShownChecks } from './stepImplementPrompts.types';
import { keepRound } from './stepRounds';
import { repairable } from './stepScore';
import { templateFor } from './stepTemplates';
import { judge, type Judged } from './stepTester';
import {
	meteredAsk,
	owned,
	runStepTask,
	type StepReceipts,
	type StepTaskOptions,
	type StepTaskResult
} from './stepTask';

export type { Implemented } from './stepImplement.types';

const code = (name: string) => /\.(svelte|[cm]?[jt]sx?)$/.test(name);
/** Types first, then error classes, then the rest, a component last: each file sees the earlier ones. */
const order = (name: string) =>
	name.endsWith('.types.ts') ? 0 : /Error\.ts$/.test(name) ? 1 : name.endsWith('.svelte') ? 3 : 2;
/** Files a unit of this process has taken away and not put back: they hold no existing code. */
const away = new Set<string>();

/**
 * The build step when the model implements: the module's own code is taken away, Haiku writes it
 * from the contract and from every check as its judge has it, and the code is corrected from the
 * checks a judge decided against it until they pass or the rounds end. Each round's code and
 * failed checks are kept.
 */
export async function implementTask(options: StepTaskOptions): Promise<Implemented> {
	const { task, cwd, out } = options;
	const files = owned(task)
		.filter(code)
		.sort((a, b) => order(a) - order(b));
	const originals = new Map(files.map((file) => [file, readFileSync(resolve(cwd, file), 'utf8')]));
	// Never a dependency: the unit's own files, and a file another unit in flight has taken away.
	const context = dependencyContext(
		cwd,
		files.map((name) => ({ name, text: originals.get(name) ?? '' })),
		undefined,
		[...owned(task), ...[...away].map((file) => relative(cwd, file))]
	);
	const restore = () => {
		for (const [file, text] of originals) writeFileSync(resolve(cwd, file), text);
		for (const file of files) away.delete(resolve(cwd, file));
	};
	appendFileSync(join(out, 'withheld.txt'), files.map((file) => file + '\n').join(''));
	for (const file of files) away.add(resolve(cwd, file));
	const saved = join(out, 'implemented', task.module.id);
	const write = (file: string, text: string) => {
		writeFileSync(resolve(cwd, file), text);
		mkdirSync(dirname(join(saved, file)), { recursive: true });
		writeFileSync(join(saved, file), text);
	};
	const record = (event: object) =>
		appendEvent(out, { ...event, unit: task.module.id, atMs: Date.now() });
	try {
		for (const file of files) write(file, '');
		const work = { options, files, originals, context, record, write, saved };
		return { ...(await implement(work)), restore };
	} catch (error) {
		restore();
		throw error;
	}
}

async function implement(start: Omit<Work, 'ask'>): Promise<Omit<Implemented, 'restore'>> {
	const { options, files } = start;
	const { task, cwd } = options;
	const unit = task.module.id;
	const details = JSON.parse(
		task.instructions!.slice(task.instructions!.indexOf('\n') + 1)
	) as ContractDetails;
	const tasks = process.env.HARNESS_STEP_TESTER_TASKS;
	const shown: ShownChecks = { judge: judgeRows(cwd, tasks, unit), fallback: [] };
	const promptFile = contractFile(start, details, shown);
	const receipts: StepReceipts = { calls: 0, costUsd: 0, inputTokens: 0, outputTokens: 0 };
	const ask = meteredAsk({ ...options, callBudget: 0.6 }, promptFile, receipts);
	const work: Work = { ...start, ask };
	await author(work, 0);
	const testing = { ...options, rowRepair: false, hideReferences: true };
	const frozen = loadFrozen(process.env.HARNESS_STEP_FROZEN_TESTS, unit);
	let judged: Judged | undefined;
	const test = async (kept?: StepTaskResult['draft']) => {
		if (!tasks) return frozen ? runFrozen(testing, frozen) : runStepTask({ ...testing, kept });
		const run = judge(testing, tasks, details.exampleTests, frozen);
		judged = run.judged;
		shown.fallback = run.judged.fallback;
		return run.result;
	};
	const { result, rounds } = await repairRounds(work, test, shown);
	const tests = task.verificationFiles ?? [];
	const existing = tests.filter((name) => !task.module.files.includes(name));
	const hidden = hiddenTests(cwd, existing);
	work.record({
		event: 'hidden-tests',
		ok: hidden?.ok,
		passed: hidden?.passed,
		total: hidden?.total
	});
	return {
		result: {
			...result,
			calls: result.calls + receipts.calls,
			costUsd: result.costUsd + receipts.costUsd
		},
		rounds,
		files,
		hidden,
		tests: tasks ? 'shared tester' : frozen ? 'frozen before implementation' : 'haiku',
		undecided:
			judged?.undecided.length ?? (frozen ? details.exampleTests.length - frozen.proven.length : 0),
		judged,
		templates: [...new Set(files.map((file) => templateFor(file, unit)))]
	};
}

/** Write the unit's shared prompt: rules, contract, each check as its judge has it, dependencies. */
function contractFile(
	start: Omit<Work, 'ask'>,
	details: ContractDetails,
	shown: ShownChecks
): string {
	const { task, out } = start.options;
	const file = join(out, 'step-prompts', task.module.id + '.implement.txt');
	mkdirSync(dirname(file), { recursive: true });
	writeFileSync(
		file,
		contractPrompt({
			unit: task.module.id,
			files: start.files,
			contract: task.wantedContract,
			details,
			judge: shown.judge,
			dependencies: start.context.files,
			omitted: start.context.omitted
		})
	);
	return file;
}

/**
 * Judge the written code, then send the checks a judge decided against it back to the model, up to
 * HARNESS_IMPLEMENT_ROUNDS times. An undecided check or a defective row never goes back: no change
 * to the code decides it. Every judged round is kept, the first writing as round 0.
 */
async function repairRounds(
	work: Work,
	test: (kept?: StepTaskResult['draft']) => Promise<StepTaskResult> | StepTaskResult,
	shown: ShownChecks
): Promise<{ result: StepTaskResult; rounds: number }> {
	const { saved, files } = work;
	const keep = (round: number, run: StepTaskResult, before?: StepTaskResult) =>
		work.record(
			keepRound({
				saved,
				cwd: work.options.cwd,
				files,
				round,
				outcomes: run.outcomes,
				assembly: run.assembly,
				before: before?.outcomes
			})
		);
	let result = await test();
	keep(0, result);
	let spent = { calls: result.calls, costUsd: result.costUsd };
	const limit = Number(process.env.HARNESS_IMPLEMENT_ROUNDS ?? 2);
	let rounds = 0;
	while ((result.failed.some(repairable) || result.assembly) && rounds < limit) {
		rounds++;
		const before = result;
		const failures = repairText(result.failed.filter(repairable), shown, result.assembly);
		await author(work, rounds, failures);
		result = await test(result.draft);
		spent = { calls: spent.calls + result.calls, costUsd: spent.costUsd + result.costUsd };
		keep(rounds, result, before);
	}
	return { result: { ...result, ...spent }, rounds };
}
