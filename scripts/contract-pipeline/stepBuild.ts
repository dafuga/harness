// @harness-uid u_h2cj5iwl23
import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { renderStepFile, type StepCase, type StepDraft } from './stepAssemble';
import {
	buildCase,
	checkCase,
	type CaseOptions,
	type CaseStart,
	type StepOutcome
} from './stepCase';
import { runLimited } from './stepLimit';
import { reviewRows } from './stepReview';
import { repairRow, repairRows } from './stepRowRepair';
import { buildSetup } from './stepSetup';
import { retryWithSiblings } from './stepSiblings';

export { caseReply, type StepOutcome } from './stepCase';

const secondPassAttempts = Number(process.env.HARNESS_STEP_SECOND ?? 3);

export interface StepBuildOptions extends CaseOptions {
	parallel?: number;
	attempts?: number;
	/** Rows already proven by an earlier round; they are kept and not asked again. */
	kept?: StepDraft;
	/** Ask for one review of every passed row and keep a stronger body that passes again. */
	review?: boolean;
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
	const retried = await retryWithSiblings(
		options.skeleton.cases,
		first,
		width,
		(test, index, retry) =>
			retry.from.stuck
				? Promise.resolve(retry.from)
				: buildCase(options, setup, test, index, { ...retry, tries: secondPassAttempts })
	);
	const built = await repairRows(options, retried, width, (test, index, start) =>
		buildCase(options, setup, test, index, start)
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
	const rebuild = (test: StepCase, at: number, start: CaseStart) =>
		buildCase(options, setup, test, at, start);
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
		// A stuck row goes back to the contract author at once, not after the whole module.
		return buildCase(options, setup, test, index, start).then((outcome) =>
			outcome.stuck ? repairRow(options, outcome, index, start.examples, rebuild) : outcome
		);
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
