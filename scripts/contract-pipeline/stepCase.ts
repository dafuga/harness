// @harness-uid u_h2cj5iwl23
import { z } from 'zod';
import { verifyCaseOperands } from './assertionOperands';
import { renderStepFile, type StepCase, type StepDraft, type StepSkeleton } from './stepAssemble';
import { askStep, type StepAsk } from './stepAsk';
import type { StepCheck } from './stepCheck';
import { fixtureBody, fixtureNote } from './stepFixture';
import { bodyProblem, nativeTags, stripObservations } from './stepGuards';
import { laneNote, switchLane } from './stepLane';
import { casePrompt, type StepFailure, type StepRow } from './stepPrompts';
import { failureSignature, type RowRevision } from './stepRowRepair';
import { runScratch } from './stepScratch';
import type { CheckCause } from './stepScore.types';

export const caseReply = z.strictObject({
	imports: z.array(z.string().min(8).max(400)).max(12),
	body: z.string().min(10).max(12_000)
});

export interface CaseOptions {
	cwd: string;
	testPath: string;
	rows: StepRow[];
	skeleton: StepSkeleton;
	ask: StepAsk;
	/** The contract author. When set, a row that fails the same way twice stops and goes back to it. */
	repair?: StepAsk;
	check: StepCheck;
	signal: AbortSignal;
	record?: (event: Record<string, unknown>) => void;
}

export interface StepOutcome {
	name: string;
	ok: boolean;
	attempts: number;
	imports: string[];
	body: string;
	diagnostic?: string;
	/** Why a failed check failed, when a judge of the implement step said so. */
	cause?: CheckCause;
	/** Two runs in a row failed the same way: more tries of the same row are not expected to help. */
	stuck?: boolean;
	/** The contract author corrected this row after the runs showed it could not be proven as written. */
	revised?: RowRevision;
}

export type CaseExample = { name: string; body: string };
export type CaseStart = {
	from?: StepOutcome;
	examples?: CaseExample[];
	tries: number;
	/** Keep the attempt count of `from` but start without its failure: the row itself changed. */
	fresh?: boolean;
};

/** Ask for one row until it passes its own run, the tries end, or it fails the same way twice. */
export async function buildCase(
	options: CaseOptions,
	setup: StepDraft,
	test: StepCase,
	index: number,
	retry: CaseStart
): Promise<StepOutcome> {
	const renderTop = () =>
		renderStepFile(options.skeleton, { ...setup, bodies: new Map() }, '\u0000');
	let top = renderTop();
	const last: StepOutcome = retry.from
		? { ...retry.from, stuck: undefined }
		: { name: test.name, ok: false, attempts: 0, imports: [], body: '' };
	let failure: StepFailure | undefined =
		retry.from && !retry.fresh
			? { previous: last.body, diagnostic: last.diagnostic ?? '', attempt: last.attempts }
			: undefined;
	const written = retry.from ? undefined : fixtureBody(options.rows[index].fixture);
	if (written) {
		const problem = await checkFixture(options, setup, test, written, index);
		options.record?.({ event: 'fixture-result', row: test.name, ok: !problem, problem });
		if (!problem) return { ...last, body: written, ok: true };
		Object.assign(last, { body: written, diagnostic: problem });
		failure = { previous: written, diagnostic: fixtureNote + '\n' + problem, attempt: 0 };
	}
	let seen = failure && failureSignature(failure.diagnostic);
	const end = last.attempts + retry.tries;
	for (let attempt = last.attempts + 1; attempt <= end; attempt++) {
		last.attempts = attempt;
		const step = 'case-' + (index + 1);
		const prompt = casePrompt(options.rows[index], test, top, failure, retry.examples);
		const reply = await askStep(options.ask, options.signal, { step, attempt, prompt }, caseReply);
		if (!('problem' in reply)) reply.data.body = nativeTags(reply.data.body);
		const problem =
			'problem' in reply ? reply.problem : await checkCase(options, setup, test, reply.data, index);
		if (!('problem' in reply)) Object.assign(last, reply.data);
		options.record?.({ event: 'step-result', step, attempt, ok: !problem, problem });
		if (!problem) return { ...last, body: stripObservations(last.body), ok: true };
		failure = { previous: last.body, diagnostic: problem, attempt };
		last.diagnostic = problem;
		const signature = failureSignature(problem);
		if (switchLane(options, test, attempt)) {
			top = renderTop();
			failure.diagnostic = laneNote + '\n' + problem;
			options.record?.({ event: 'lane-switched', step, row: test.name, attempt });
		} else if (options.repair && signature && signature === seen) {
			options.record?.({ event: 'row-stuck', step, row: test.name, attempt, signature });
			return { ...last, stuck: true };
		}
		seen = signature;
	}
	return last;
}

/** Static guards, the locked operands, then one real run of the row alone. */
export async function checkCase(
	options: CaseOptions,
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

/** A test the script wrote from fixture data: the locked values are checked, then it runs alone. */
function checkFixture(
	options: CaseOptions,
	setup: StepDraft,
	test: StepCase,
	body: string,
	index: number
): Promise<string | undefined> {
	const draft = {
		imports: setup.imports,
		setup: setup.setup,
		bodies: new Map([[test.name, body]])
	};
	const render = () => renderStepFile(options.skeleton, draft, test.name);
	return runScratch(options, 'case-' + (index + 1), render, (source) => {
		if (test.evidence) verifyCaseOperands(source, test.name, test.evidence);
	});
}
