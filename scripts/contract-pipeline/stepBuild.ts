// @harness-uid u_h2cj5iwl23
import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { z } from 'zod';
import { verifyCaseOperands } from './assertionOperands';
import { renderStepFile, type StepCase, type StepDraft, type StepSkeleton } from './stepAssemble';
import type { StepCheck } from './stepCheck';
import { askStep, type StepAsk } from './stepAsk';
import { bodyProblem, nativeTags, stripObservations } from './stepGuards';
import { laneNote, switchLane } from './stepLane';
import { runLimited } from './stepLimit';
import { casePrompt, type StepFailure, type StepRow } from './stepPrompts';
import { reviewRows } from './stepReview';
import { runScratch } from './stepScratch';
import { buildSetup } from './stepSetup';
import { retryWithSiblings } from './stepSiblings';

export const caseReply = z.strictObject({
	imports: z.array(z.string().min(8).max(400)).max(12),
	body: z.string().min(10).max(12_000)
});

const secondPassAttempts = Number(process.env.HARNESS_STEP_SECOND ?? 3);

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
	const first = await firstPass(options, setup, width);
	const built = await retryWithSiblings(
		options.skeleton.cases,
		first,
		width,
		(test, index, retry) =>
			buildCase(options, setup, test, index, { ...retry, tries: secondPassAttempts })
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

type Example = { name: string; body: string };
type Start = { from?: StepOutcome; examples?: Example[]; tries: number };

/**
 * One row of each lane is asked first, once. A row that passes shows the others the fixture, the
 * mount call and the way values are read that really work in this file, so fewer of them need a retry.
 */
async function firstPass(
	options: StepBuildOptions,
	setup: StepDraft,
	width: number
): Promise<StepOutcome[]> {
	const cases = options.skeleton.cases;
	const tries = options.attempts ?? 4;
	const kept = (name: string) => options.kept?.bodies.has(name);
	const open = cases.map((test, index) => ({ test, index })).filter(({ test }) => !kept(test.name));
	const leads = [false, true]
		.map((lane) => open.find(({ test }) => test.browser === lane)?.index)
		.filter((index): index is number => index !== undefined && open.length > 2);
	const led = new Map<number, StepOutcome>();
	await runLimited(leads, width, async (index) =>
		led.set(index, await buildCase(options, setup, cases[index], index, { tries: 1 }))
	);
	const proven = [...led.values()].filter((outcome) => outcome.ok);
	const examples = (test: StepCase) =>
		proven
			.map(({ name, body }) => ({ name, body, same: caseLane(cases, name) === test.browser }))
			.sort((a, b) => Number(b.same) - Number(a.same));
	return runLimited(cases, width, (test, index) => {
		const from = led.get(index);
		if (kept(test.name)) return Promise.resolve(keptOutcome(test.name, options.kept!));
		if (from?.ok) return Promise.resolve(from);
		const start = { from, examples: examples(test), tries: tries - (from ? 1 : 0) };
		return buildCase(options, setup, test, index, start);
	});
}

const caseLane = (cases: StepCase[], name: string) =>
	cases.find((row) => row.name === name)?.browser;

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
	retry: Start
): Promise<StepOutcome> {
	const row = options.rows[index];
	const renderTop = () =>
		renderStepFile(options.skeleton, { ...setup, bodies: new Map() }, '\u0000');
	let top = renderTop();
	const last: StepOutcome = retry.from
		? { ...retry.from }
		: { name: test.name, ok: false, attempts: 0, imports: [], body: '' };
	let failure: StepFailure | undefined = retry.from && {
		previous: last.body,
		diagnostic: last.diagnostic ?? '',
		attempt: last.attempts
	};
	const end = last.attempts + retry.tries;
	for (let attempt = last.attempts + 1; attempt <= end; attempt++) {
		last.attempts = attempt;
		const step = 'case-' + (index + 1);
		const prompt = casePrompt(row, test, top, failure, retry.examples);
		const request = { step, attempt, prompt };
		const reply = await askStep(options.ask, options.signal, request, caseReply);
		if (!('problem' in reply)) reply.data.body = nativeTags(reply.data.body);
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
