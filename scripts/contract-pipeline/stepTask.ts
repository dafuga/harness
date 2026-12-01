// @harness-uid u_h2cj5iwl23
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import type { ModuleTask } from '../../src/repositories/agents-providers/ModuleTaskRepository.types';
import {
	assertionOperands,
	generatedContractTest,
	prepareAssertionCases
} from './contractAssertionCases';
import { liveAdapters } from './liveAdapters';
import { appendEvent } from './pipelineArtifacts';
import type { PipelineAdapters } from './pipeline.types';
import { readSkeleton, type StepDraft } from './stepAssemble';
import type { StepAsk } from './stepAsk';
import { stepBuild, type StepBuildResult } from './stepBuild';
import { stepWorkspace, vitestStepCheck, type StepCheck } from './stepCheck';
import { dependencySources } from './stepContext';
import { placeFixtures } from './stepFixture';
import { stepSystemPrompt, type StepRow } from './stepPrompts';
import { typedStepCheck, typeOnlyNote, typeOnlyUnit } from './stepTypeCheck';

type StepTaskInput = Pick<
	ModuleTask,
	'module' | 'verificationFiles' | 'instructions' | 'wantedContract'
>;

export interface StepTaskOptions {
	task: StepTaskInput;
	cwd: string;
	out: string;
	signal: AbortSignal;
	/** API-equivalent cap for one step call. */
	callBudget?: number;
	/** How long one step call may take; two minutes when not given. */
	callTimeoutMs?: number;
	effort?: 'low' | 'medium';
	parallel?: number;
	attempts?: number;
	kept?: StepDraft;
	/** A row that cannot be proven goes back to the contract author once. The caller stores the revised rows. */
	rowRepair?: boolean;
	adapters?: Pick<PipelineAdapters, 'model'>;
	check?: StepCheck;
	/** The module's existing tests stay hidden from the builder: they are the acceptance set. */
	hideReferences?: boolean;
}

export interface StepReceipts {
	calls: number;
	costUsd: number;
	inputTokens: number;
	outputTokens: number;
}

export type StepTaskResult = StepBuildResult & StepReceipts;

type Details = {
	behavior?: unknown;
	fixtureGuidance?: unknown;
	exampleTests: StepRow[];
};

/** True when the task is an assertion build the step runner can take instead of one large prompt. */
export function stepBuildEnabled(task: Pick<ModuleTask, 'verificationFiles'>): boolean {
	return (
		process.env.HARNESS_STEP_BUILD === '1' && Boolean(generatedContractTest(task.verificationFiles))
	);
}

/** Run the step chain for one admitted module task inside its checkout. */
export async function runStepTask(options: StepTaskOptions): Promise<StepTaskResult> {
	const { task, cwd, out } = options;
	const testPath = generatedContractTest(task.verificationFiles);
	if (!testPath || !task.instructions)
		throw new Error('Step build needs a generated contract test.');
	await prepareAssertionCases(task as ModuleTask, cwd);
	const details = JSON.parse(
		task.instructions.slice(task.instructions.indexOf('\n') + 1)
	) as Details;
	const current = await readFile(resolve(cwd, testPath), 'utf8');
	const skeleton = readSkeleton(current, assertionOperands(current));
	if (skeleton.cases.length !== details.exampleTests.length)
		throw new Error('The locked rows and the skeleton tests differ in number.');
	placeFixtures(details.exampleTests, stepWorkspace(testPath), owned(task));
	if (typeOnlyUnit(cwd, owned(task)))
		for (const row of details.exampleTests)
			row.guidance = [typeOnlyNote, row.guidance].filter(Boolean).join(' ');
	const promptFile = await writeSystemPrompt(options, testPath, details);
	const receipts: StepReceipts = { calls: 0, costUsd: 0, inputTokens: 0, outputTokens: 0 };
	const result = await stepBuild({
		cwd,
		testPath,
		rows: details.exampleTests,
		skeleton,
		ask: meteredAsk(options, promptFile, receipts),
		repair: options.rowRepair
			? meteredAsk(options, promptFile, receipts, 'build-sonnet')
			: undefined,
		check: unitCheck(options, testPath),
		signal: options.signal,
		record: (event) => appendEvent(out, { ...event, unit: task.module.id, atMs: Date.now() }),
		parallel: options.parallel,
		attempts: options.attempts,
		kept: options.kept,
		review: process.env.HARNESS_STEP_REVIEW !== '0'
	});
	return { ...result, ...receipts };
}

/** A unit that exports only types has each passing row type-checked too: that is its final check. */
function unitCheck(options: StepTaskOptions, testPath: string): StepCheck {
	const { task, cwd } = options;
	const check = options.check ?? vitestStepCheck(cwd);
	const sources = owned(task);
	if (!typeOnlyUnit(cwd, sources)) return check;
	return typedStepCheck(check, { cwd, workspace: stepWorkspace(testPath), sources });
}

export function owned(task: StepTaskInput): string[] {
	const tests = new Set(task.verificationFiles);
	return task.module.files.filter((name) => !tests.has(name));
}

async function writeSystemPrompt(options: StepTaskOptions, testPath: string, details: Details) {
	const { task, cwd, out } = options;
	const tests = new Set(task.verificationFiles);
	const read = (names: string[]) =>
		Promise.all(
			names.map(async (name) => ({
				name,
				text: (await readFile(resolve(cwd, name), 'utf8')).slice(0, 24_000)
			}))
		);
	const sources = await read(
		task.module.files.filter((name) => !tests.has(name) && !/\.css$/.test(name))
	);
	const text = stepSystemPrompt({
		unit: task.module.id,
		testPath,
		contract: task.wantedContract,
		behavior: details.behavior,
		guidance: typeof details.fixtureGuidance === 'string' ? details.fixtureGuidance : undefined,
		sources,
		dependencies: dependencySources(cwd, sources),
		references: options.hideReferences
			? []
			: await read([...tests].filter((name) => name !== testPath))
	});
	const directory = join(out, 'step-prompts');
	await mkdir(directory, { recursive: true, mode: 0o700 });
	const file = join(directory, task.module.id + '.txt');
	await writeFile(file, text, { mode: 0o600 });
	return file;
}

/** Haiku output is served at a fixed total rate: more calls in flight only makes each one slower. */
const callWidth = Math.max(1, Number(process.env.HARNESS_STEP_CALLS ?? 16));
let inFlight = 0;
const waiting: (() => void)[] = [];
async function callSlot<T>(job: () => Promise<T>): Promise<T> {
	if (inFlight >= callWidth) await new Promise<void>((go) => waiting.push(go));
	else inFlight++;
	try {
		return await job();
	} finally {
		const next = waiting.shift();
		if (next) next();
		else inFlight--;
	}
}

export function meteredAsk(
	options: StepTaskOptions,
	sharedPromptFile: string,
	receipts: StepReceipts,
	stage: 'build' | 'build-sonnet' = 'build'
): StepAsk {
	const adapters = options.adapters ?? liveAdapters(options.cwd);
	return ({ step, attempt, prompt, schema }) =>
		callSlot(async () => {
			const started = Date.now();
			const event = { event: 'step-model', unit: options.task.module.id, step, attempt, stage };
			receipts.calls++;
			try {
				const model = await adapters.model({
					stage,
					effort: options.effort ?? 'low',
					unit: options.task.module.id,
					schema,
					prompt,
					sharedPromptFile,
					budget: (options.callBudget ?? 0.15) * (stage === 'build' ? 1 : 5),
					signal: AbortSignal.any([
						options.signal,
						AbortSignal.timeout(options.callTimeoutMs ?? 120_000)
					])
				});
				receipts.costUsd += model.costUsd;
				receipts.inputTokens +=
					(model.usage?.input_tokens ?? 0) +
					(model.usage?.cache_creation_input_tokens ?? 0) +
					(model.usage?.cache_read_input_tokens ?? 0);
				receipts.outputTokens += model.usage?.output_tokens ?? 0;
				appendEvent(options.out, {
					...event,
					durationMs: Date.now() - started,
					costUsd: model.costUsd,
					usage: model.usage
				});
				return model.data;
			} catch (error) {
				const reason = error instanceof Error ? error.message.slice(0, 200) : 'unknown';
				appendEvent(options.out, { ...event, durationMs: Date.now() - started, error: reason });
				throw error;
			}
		});
}
