// @harness-uid u_h2cj5iwl23
import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { z } from 'zod';
import { verifyCaseOperands } from './assertionOperands';
import { renderStepFile, type StepCase, type StepDraft, type StepSkeleton } from './stepAssemble';
import type { StepCheck } from './stepCheck';
import { askStep, type StepAsk } from './stepAsk';
import { bodyProblem, stripObservations } from './stepGuards';
import { laneNote, switchLane } from './stepLane';
import { runLimited } from './stepLimit';
import { casePrompt, type StepFailure, type StepRow } from './stepPrompts';
import { reviewRows } from './stepReview';
import { runScratch } from './stepScratch';
import { buildSetup } from './stepSetup';
import { retryWithSiblings, type SiblingRetry } from './stepSiblings';

export const caseReply = z.strictObject({
	imports: z.array(z.string().min(8).max(400)).max(12),
	body: z.string().min(10).max(12_000)
});

const secondPassAttempts = 3;

export interface StepBuildOptions {
	cwd: string;
	testPath: string;
	rows: StepRow[];
	skeleton: StepSkeleton;
	ask: StepAsk;
	check: StepCheck;
	signal: AbortSignal;
	record?: (event: Record<string, unknown>) => void;
	parallel?: number;
	attempts?: number;
	/** Rows already proven by an earlier round; they are kept and not asked again. */
	kept?: StepDraft;
	/** Ask for one review of every passed row and keep a stronger body that passes again. */
	review?: boolean;
}

export interface StepOutcome {
	name: string;
	ok: boolean;
	attempts: number;
	imports: string[];
	body: string;
	diagnostic?: string;
}

export interface StepBuildResult {
	source: string;
	draft: StepDraft;
	outcomes: StepOutcome[];
	failed: StepOutcome[];
	assembly?: string;
}

/** Build the generated contract test one checked piece at a time and write the assembled file. */
export async function stepBuild(options: StepBuildOptions): Promise<StepBuildResult> {
	const setup = options.kept ?? (await buildSetup(options));
	const width = options.parallel ?? 3;
	const first = await runLimited(options.skeleton.cases, width, (test, index) =>
		options.kept?.bodies.has(test.name)
			? Promise.resolve(keptOutcome(test.name, options.kept))
			: buildCase(options, setup, test, index)
	);
	const built = await retryWithSiblings(
		options.skeleton.cases,
		first,
		width,
		(test, index, retry) => buildCase(options, setup, test, index, retry)
	);
	const outcomes = options.review ? await reviewPassed(options, setup, width, built) : built;
	const passed = outcomes.filter((outcome) => outcome.ok);
	const draft: StepDraft = {
		imports: [...setup.imports, ...passed.flatMap((outcome) => outcome.imports)],
		setup: setup.setup,
		bodies: new Map(passed.map((outcome) => [outcome.name, outcome.body]))
	};
	const source = renderStepFile(options.skeleton, draft);
	await writeFile(resolve(options.cwd, options.testPath), source, 'utf8');
	const failed = outcomes.filter((outcome) => !outcome.ok);
	const assembly = failed.length ? undefined : await checkAssembly(options);
	return { source, draft, outcomes, failed, assembly };
}

function reviewPassed(
	options: StepBuildOptions,
	setup: StepDraft,
	width: number,
	built: StepOutcome[]
): Promise<StepOutcome[]> {
	return reviewRows(
		{
			...options,
			cases: options.skeleton.cases,
			top: renderStepFile(options.skeleton, { ...setup, bodies: new Map() }, '\u0000'),
			width,
			check: (test, candidate, index) => checkCase(options, setup, test, candidate, index)
		},
		built
	);
}

function keptOutcome(name: string, kept: StepDraft): StepOutcome {
	return { name, ok: true, attempts: 0, imports: [], body: kept.bodies.get(name) ?? '' };
}

async function checkAssembly(options: StepBuildOptions): Promise<string | undefined> {
	const result = await options.check(options.testPath, options.signal);
	options.record?.({ event: 'step-check', step: 'assembly', ...result });
	return result.ok ? undefined : result.diagnostic;
}

async function buildCase(
	options: StepBuildOptions,
	setup: StepDraft,
	test: StepCase,
	index: number,
	retry?: SiblingRetry<StepOutcome>
): Promise<StepOutcome> {
	const row = options.rows[index];
	const renderTop = () =>
		renderStepFile(options.skeleton, { ...setup, bodies: new Map() }, '\u0000');
	let top = renderTop();
	const last: StepOutcome = retry
		? { ...retry.from }
		: { name: test.name, ok: false, attempts: 0, imports: [], body: '' };
	let failure: StepFailure | undefined = retry && {
		previous: last.body,
		diagnostic: last.diagnostic ?? '',
		attempt: last.attempts
	};
	const end = last.attempts + (retry ? secondPassAttempts : (options.attempts ?? 4));
	for (let attempt = last.attempts + 1; attempt <= end; attempt++) {
		last.attempts = attempt;
		const step = 'case-' + (index + 1);
		const prompt = casePrompt(row, test, top, failure, retry?.examples);
		const request = { step, attempt, prompt };
		const reply = await askStep(options.ask, options.signal, request, caseReply);
		const problem =
			'problem' in reply ? reply.problem : await checkCase(options, setup, test, reply.data, index);
		if (!('problem' in reply)) Object.assign(last, reply.data);
		options.record?.({ event: 'step-result', step, attempt, ok: !problem, problem });
		if (!problem) return { ...last, body: stripObservations(last.body), ok: true };
		failure = { previous: last.body, diagnostic: problem, attempt };
		last.diagnostic = problem;
		if (switchLane(options, test, attempt)) {
			top = renderTop();
			failure.diagnostic = laneNote + '\n' + problem;
			options.record?.({ event: 'lane-switched', step, row: test.name, attempt });
		}
	}
	return last;
}

async function checkCase(
	options: StepBuildOptions,
	setup: StepDraft,
	test: StepCase,
	reply: z.infer<typeof caseReply>,
	index: number
): Promise<string | undefined> {
	const render = () =>
		renderStepFile(
			options.skeleton,
			{
				imports: [...setup.imports, ...reply.imports],
				setup: setup.setup,
				bodies: new Map([[test.name, reply.body]])
			},
			test.name
		);
	return runScratch(options, 'case-' + (index + 1), render, (source) => {
		const component = options.testPath.includes('.component.');
		const problem = bodyProblem(reply.body, test, options.rows[index], setup.setup, component);
		if (problem) throw new Error(problem);
		if (test.evidence) verifyCaseOperands(source, test.name, test.evidence);
	});
}
