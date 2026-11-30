// @harness-uid u_gs5pnxnxt4
import { parseUnpinned } from './fixedTaskRoute';
import { trackerNeonHighHold } from './trackerExplicitModel';
import type { TrackerLadderConfig, TrackerModelRung } from './parseTrackerModelSpec.types';
import type {
	TrackerGeminiAdapter,
	TrackerModelEvidence,
	TrackerModelFailure
} from './trackerEscalation.types';

const efforts = ['low', 'medium', 'high', 'xhigh', 'max'];
const astra: TrackerModelRung = {
	id: 'astra',
	cli: 'codex',
	model: 'gpt-6.2-astra',
	effort: 'high',
	price: null
};

/** The ordinary Gemini route starts at the cheapest effort and exhausts it before changing models. */
export function geminiOverflowRungs(
	ladder: TrackerModelRung[],
	neonOnly: boolean = false,
	{
		neonHighApproved = false,
		neonDefaultEffort
	}: {
		neonHighApproved?: boolean;
		neonDefaultEffort?: 'medium';
	} = {}
): TrackerModelRung[] {
	const models = neonOnly ? ['gemini-4-neon'] : ['gemini-4-hydrogen', 'gemini-4-neon'];
	const levels = efforts.slice(neonOnly && neonDefaultEffort ? 1 : 0, -1);
	return models
		.flatMap((model) => levels.map((effort) => parseUnpinned(`${model}:${effort}`, ladder)))
		.filter((step) => !trackerNeonHighHold(step, neonHighApproved));
}

/** Only a completed failure or quality incident advances the Gemini route. */
export function geminiOverflowPick(
	steps: readonly TrackerModelRung[],
	evidence?: TrackerModelEvidence
): TrackerModelRung {
	const realEvidence = evidence && { ...evidence, failed: struggles(evidence) };
	return steps[climbedStep(steps, realEvidence)];
}

const rank = (effort: string | null) => {
	const index = efforts.indexOf(effort ?? '');
	return index < 0 ? efforts.length : index;
};

// An incident names a rung ("opus") or a model ("claude-opus-5-5"), with an optional effort.
function sameModel(model: string, named: string) {
	const [name] = named.toLowerCase().split(':');
	return model === name || model.split('-').includes(name);
}

/** The first step above every step of this route that already failed on the item. */
export function climbedStep(
	steps: readonly TrackerModelRung[],
	evidence?: TrackerModelEvidence
): number {
	const failed = [...(evidence?.failed ?? []), ...(evidence?.incidents ?? []).map(incidentFailure)];
	let next = 0;
	steps.forEach((step, index) => {
		const covered = failed.some(
			({ model, effort }) => sameModel(step.model, model) && rank(effort) >= rank(step.effort)
		);
		if (covered) next = index + 1;
	});
	return Math.min(next, steps.length - 1);
}

function incidentFailure(spec: string): TrackerModelFailure {
	const [model, effort] = spec.split(':');
	return { model, effort: effort ?? null };
}

// A lost session may be a restart or an install, so only real failures count against a model.
const struggles = ({ failed }: TrackerModelEvidence) => failed.filter(({ lost }) => !lost);

/** Opus is struggling after two failed attempts on the item, or one model-quality incident. */
function opusStruggles(evidence: TrackerModelEvidence) {
	const opus = (model: string) => sameModel('claude-opus-5-5', model);
	const failures = struggles(evidence).filter(({ model }) => opus(model));
	return failures.length >= 2 || evidence.incidents.some(opus);
}

function struck(rung: TrackerModelRung, evidence: TrackerModelEvidence) {
	return (
		struggles(evidence).some(({ model }) => model === rung.model) ||
		evidence.incidents.some((named) => sameModel(rung.model, named))
	);
}

/** Fable, then Astra, then Gemini when it is switched on and has a launch route. */
export function escalationRungs(
	ladder: TrackerModelRung[],
	cfg?: TrackerLadderConfig,
	gemini?: TrackerGeminiAdapter
): TrackerModelRung[] {
	const rungs = [parseUnpinned('fable:high', ladder), astra];
	const settings = cfg?.autolaunch?.gemini;
	if (!settings?.enabled) return rungs;
	const carbon =
		gemini?.(settings.model) ?? parseUnpinned(settings.model ?? 'gemini-4-carbon:high', ladder);
	return carbon.cli === 'gemini' ? [...rungs, carbon] : rungs;
}

/** The rung hard work moves to once Opus struggles, or undefined while it does not. */
export function trackerEscalation(
	evidence: TrackerModelEvidence | undefined,
	{
		ladder,
		cfg,
		claudeOnly,
		neonHighApproved = false
	}: {
		ladder: TrackerModelRung[];
		cfg?: TrackerLadderConfig;
		claudeOnly: boolean;
		neonHighApproved?: boolean;
	}
) {
	if (!evidence || !opusStruggles(evidence)) return undefined;
	const eligible = escalationRungs(ladder, cfg).filter(
		(step) => (!claudeOnly || step.cli === 'claude') && !trackerNeonHighHold(step, neonHighApproved)
	);
	const rung = eligible.find((candidate) => !struck(candidate, evidence)) ?? eligible.at(-1)!;
	return { rung, why: `hard escalation after Opus struggled: ${rung.id} ${rung.effort}` };
}
