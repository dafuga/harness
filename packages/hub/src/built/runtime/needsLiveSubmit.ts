import { outputValue } from './hubAssemblySteps';
import { NeedsLiveError, needsAnswerPath, needsAskFromOpenAsk } from './needsLiveRuntime';
import { clearAnswerId, stableAnswerId } from '../../routes/api/hub-home/needsAnswerClient';
import type { HubStepExecute } from './hubAssemblyRuntime.types';
import type {
	HomeOpenAsk,
	NeedsLiveAsk,
	NeedsLiveErrorCode,
	NeedsLiveSubmitDeps,
	NeedsOptionChoice
} from './needsLiveRuntime.types';

const maxOtherText = 2000;
const optionStepKeys = [
	'NeedsYouAnswerFactory::submit-answer',
	'NeedsYouAnswerFactory::submit-option-answer'
];
const otherStepKeys = ['NeedsYouAnswerFactory::submit-other-answer'];

function fail(code: NeedsLiveErrorCode, message: string): never {
	throw new NeedsLiveError(code, message);
}

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function stepFor(
	deps: NeedsLiveSubmitDeps,
	keys: readonly string[],
	label: string
): HubStepExecute {
	for (const key of keys) {
		const step = deps.steps[key];
		if (step) return step;
	}
	return fail('STEP_MISSING', `no registered step for ${label}`);
}

async function runStep(
	label: string,
	step: HubStepExecute,
	input: Record<string, unknown>
): Promise<Record<string, unknown>> {
	try {
		const output: unknown = await step(input);
		if (!isRecord(output)) fail('STEP_FAILED', `${label} returned no object`);
		return output;
	} catch (error) {
		if (error instanceof NeedsLiveError) throw error;
		const code = (error as { code?: unknown } | null)?.code;
		return fail('STEP_FAILED', `${label} failed${typeof code === 'string' ? `: ${code}` : ''}`);
	}
}

interface AnswerExpectation {
	answerId: string;
	option?: number;
	label?: string;
	confirmed?: boolean;
	text?: string;
}

function badDescriptor(): never {
	return fail('BAD_DESCRIPTOR', 'step returned a non-canonical answer descriptor');
}
function checkCommonBody(body: Record<string, unknown>, ask: NeedsLiveAsk, answerId: string): void {
	if (body.kind !== 'answer' || body.id !== answerId) badDescriptor();
	if (body.agentId !== ask.agentId || body.itemId !== ask.itemId || body.question !== ask.question)
		badDescriptor();
	if (typeof body.text !== 'string' || !body.text.trim() || body.text.length > maxOtherText)
		badDescriptor();
}
function checkOptionBody(body: Record<string, unknown>, expectation: AnswerExpectation): void {
	if (typeof body.text !== 'string') badDescriptor();
	if (body.option !== expectation.option || body.text.trim() !== expectation.label?.trim())
		badDescriptor();
	if (expectation.confirmed === true ? body.confirmed !== true : 'confirmed' in body)
		badDescriptor();
}
function checkOtherBody(body: Record<string, unknown>, expectation: AnswerExpectation): void {
	if (typeof body.text !== 'string') badDescriptor();
	if ('option' in body || 'confirmed' in body) badDescriptor();
	if (expectation.text === undefined || body.text.trim() !== expectation.text) badDescriptor();
}
/**
 * The step descriptor must be the canonical answer request for this exact ask:
 * POST /api/hub-home/chat with a HomeChatInput body the signed-in adapter
 * re-parses. Anything else fails closed and nothing is sent.
 */
function checkedDescriptor(
	value: unknown,
	ask: NeedsLiveAsk,
	expectation: AnswerExpectation
): { method: string; path: string; body: Record<string, unknown> } {
	if (!isRecord(value)) badDescriptor();
	const method = value.method;
	const path = value.path ?? value.url ?? value.endpoint;
	if (typeof method !== 'string' || method.toUpperCase() !== 'POST') badDescriptor();
	if (path !== needsAnswerPath) badDescriptor();
	const body = value.body;
	if (!isRecord(body)) badDescriptor();
	checkCommonBody(body, ask, expectation.answerId);
	if (expectation.option !== undefined) checkOptionBody(body, expectation);
	else checkOtherBody(body, expectation);
	return { method: 'POST', path: needsAnswerPath, body };
}

interface SubmitViaStepInput {
	deps: NeedsLiveSubmitDeps;
	label: string;
	keys: readonly string[];
	input: Record<string, unknown>;
	ask: NeedsLiveAsk;
	expectation: AnswerExpectation;
}
async function submitViaStep(request: SubmitViaStepInput): Promise<unknown> {
	const { deps, label, keys, input, ask, expectation } = request;
	const factory = 'NeedsYouAnswerFactory';
	const step = stepFor(deps, keys, `${factory}/${label}`);
	const output = await runStep(`${factory}/${label}`, step, input);
	const descriptor = checkedDescriptor(outputValue(output, 'answerRequest'), ask, expectation);
	try {
		const res = await deps.adapter.request(descriptor);
		const status = isRecord(res) ? res.status : undefined;
		if (status === 'queued' || status === 'sent' || status === 'refused') {
			clearAnswerId(ask);
		}
		return res;
	} catch {
		return fail('ADAPTER_ERROR', `${factory}/${label} request POST ${needsAnswerPath} failed`);
	}
}

function liveAsk(ask: HomeOpenAsk | NeedsLiveAsk): NeedsLiveAsk {
	try {
		return needsAskFromOpenAsk(ask as HomeOpenAsk);
	} catch (error) {
		if (error instanceof NeedsLiveError && error.code === 'INVALID_ASK') throw error;
		return fail('INVALID_ASK', 'ask is malformed');
	}
}

/**
 * Send one tapped choice through the actual factory submit step: the step
 * returns the canonical POST descriptor, this runtime validates it against
 * the released ask, and the injected signed-in adapter sends it.
 */
export async function submitNeedsOptionAnswer(
	deps: NeedsLiveSubmitDeps,
	askInput: HomeOpenAsk | NeedsLiveAsk,
	choice: NeedsOptionChoice
): Promise<unknown> {
	const ask = liveAsk(askInput);
	const picked = ask.options[choice.option - 1];
	if (!Number.isInteger(choice.option) || !picked)
		fail('INVALID_OPTION', `option ${choice.option} is not part of this ask`);
	if (ask.confirm && choice.confirmed !== true)
		fail('CONFIRM_REQUIRED', `this ${ask.confirm} ask needs the confirm step first`);
	const answerId = deps.newId?.() ?? stableAnswerId(ask);
	return submitViaStep({
		deps,
		label: 'submit-answer',
		keys: optionStepKeys,
		input: {
			ask,
			option: choice.option,
			...(choice.confirmed === true && { confirmed: true }),
			answerId
		},
		ask,
		expectation: {
			answerId,
			option: choice.option,
			label: picked.label,
			confirmed: choice.confirmed === true
		}
	});
}

/** Send free-text Other through the actual factory other step; the body carries no option or confirm. */
export async function submitNeedsOtherAnswer(
	deps: NeedsLiveSubmitDeps,
	askInput: HomeOpenAsk | NeedsLiveAsk,
	text: string
): Promise<unknown> {
	const ask = liveAsk(askInput);
	const trimmed = text.trim();
	if (!trimmed) fail('MISSING_ANSWER', 'other answer is empty');
	if (trimmed.length > maxOtherText) fail('ANSWER_TOO_LONG', 'other answer is too long');
	const answerId = deps.newId?.() ?? stableAnswerId(ask);
	return submitViaStep({
		deps,
		label: 'submit-other-answer',
		keys: otherStepKeys,
		input: { ask, text: trimmed, answerId },
		ask,
		expectation: { answerId, text: trimmed }
	});
}

/** Page action for one released choice: confirm asks must pass `confirmed:true` after the confirm step. */
export function needsOptionAction(
	deps: NeedsLiveSubmitDeps,
	ask: HomeOpenAsk | NeedsLiveAsk,
	option: number,
	confirmed?: boolean
): () => Promise<unknown> {
	return () => submitNeedsOptionAnswer(deps, ask, { option, confirmed });
}

/** Page action for the Other modal submission of trimmed free text. */
export function needsOtherAction(
	deps: NeedsLiveSubmitDeps,
	ask: HomeOpenAsk | NeedsLiveAsk,
	text: string
): () => Promise<unknown> {
	return () => submitNeedsOtherAnswer(deps, ask, text);
}
