import { describe, expect, test } from 'vitest';
import { NeedsLiveError, needsAnswerPath } from '../../../src/built/runtime/needsLiveRuntime';
import {
	needsOptionAction,
	needsOtherAction,
	submitNeedsOptionAnswer,
	submitNeedsOtherAnswer
} from '../../../src/built/runtime/needsLiveSubmit';
import type {
	HomeOpenAsk,
	NeedsLiveSubmitDeps
} from '../../../src/built/runtime/needsLiveRuntime.types';
import type { HubStepExecute } from '../../../src/built/runtime/hubAssemblyRuntime.types';
// Boundary doubles implement the agreed v2 descriptor contract and only record; no live answer is sent. Real built steps: needs-live-realstep.test.ts.
const ask: HomeOpenAsk = {
	itemId: 'item-1',
	agentId: 'agent-1',
	agentName: 'Release bot',
	title: 'Release build?',
	question: 'Ship the release now?',
	options: [
		{ label: 'Hold', effect: 'Wait for green checks.' },
		{ label: 'Ship now', effect: 'Publishes the build.', recommended: true }
	],
	confirm: 'deploy',
	since: '2026-12-13T00:00:00.000Z'
};
const fixedId = '11111111-2222-4333-8444-555555555555';
type StepAsk = {
	itemId: string;
	agentId: string;
	question: string;
	options: { label: string }[];
	confirm?: string;
};
function codedError(code: string): Error {
	return Object.assign(new Error(code), { code });
}
function bodyFor(
	input: Record<string, unknown>,
	extra: Record<string, unknown>
): Record<string, unknown> {
	const stepAsk = input.ask as StepAsk;
	return {
		id: input.answerId,
		agentId: stepAsk.agentId,
		itemId: stepAsk.itemId,
		kind: 'answer',
		question: stepAsk.question,
		...extra
	};
}
/** Faithful v2 step double: derives the canonical body from its step input, like buildOptionAnswer. */
function optionStepDouble(seen: Record<string, unknown>[]): HubStepExecute {
	return async (input) => {
		seen.push(input);
		const stepAsk = input.ask as StepAsk;
		if (stepAsk.confirm && input.confirmed !== true) throw codedError('CONFIRM_REQUIRED');
		const option = input.option as number;
		return {
			answerRequest: {
				method: 'POST',
				path: needsAnswerPath,
				body: bodyFor(input, {
					text: stepAsk.options[option - 1]?.label.trim(),
					option,
					...(input.confirmed === true && { confirmed: true })
				})
			}
		};
	};
}
function otherStepDouble(seen: Record<string, unknown>[]): HubStepExecute {
	return async (input) => {
		seen.push(input);
		return {
			answerRequest: {
				method: 'POST',
				path: needsAnswerPath,
				body: bodyFor(input, { text: (input.text as string).trim() })
			}
		};
	};
}
function depsWith(steps: NeedsLiveSubmitDeps['steps']) {
	const calls: { method: string; path: string; body?: unknown }[] = [];
	const deps: NeedsLiveSubmitDeps = {
		steps,
		newId: () => fixedId,
		adapter: {
			request: async (request) => {
				calls.push({ method: request.method, path: request.path, body: request.body });
				return { id: fixedId, status: 'recorded' };
			}
		}
	};
	return { deps, calls };
}
describe('needs live submission via factory step', () => {
	test('option tap runs the step contract then sends the canonical descriptor', async () => {
		const seen: Record<string, unknown>[] = [];
		const { deps, calls } = depsWith({
			'NeedsYouAnswerFactory::submit-answer': optionStepDouble(seen)
		});
		const result = await submitNeedsOptionAnswer(deps, ask, { option: 2, confirmed: true });
		expect(result).toEqual({ id: fixedId, status: 'recorded' });
		expect(seen[0]).toMatchObject({
			option: 2,
			confirmed: true,
			answerId: fixedId,
			ask: { itemId: 'item-1', agentId: 'agent-1', question: ask.question }
		});
		expect(seen[0]?.ask).not.toHaveProperty('title');
		expect(calls).toEqual([
			{
				method: 'POST',
				path: '/api/hub-home/chat',
				body: {
					id: fixedId,
					agentId: 'agent-1',
					itemId: 'item-1',
					kind: 'answer',
					question: 'Ship the release now?',
					text: 'Ship now',
					option: 2,
					confirmed: true
				}
			}
		]);
	});
	test('confirm ask refuses before the step until the confirm step is done', async () => {
		const seen: Record<string, unknown>[] = [];
		const { deps, calls } = depsWith({
			'NeedsYouAnswerFactory::submit-answer': optionStepDouble(seen)
		});
		await expect(submitNeedsOptionAnswer(deps, ask, { option: 1 })).rejects.toMatchObject({
			code: 'CONFIRM_REQUIRED'
		});
		expect(seen).toEqual([]);
		expect(calls).toEqual([]);
	});
});
describe('needs live submission refusals', () => {
	test('plain ask sends no confirmed key; out-of-range option never reaches the step', async () => {
		const seen: Record<string, unknown>[] = [];
		const { deps, calls } = depsWith({
			'NeedsYouAnswerFactory::submit-answer': optionStepDouble(seen)
		});
		await needsOptionAction(deps, { ...ask, confirm: undefined }, 1)();
		const body = calls[0]?.body as Record<string, unknown>;
		expect(body?.text).toBe('Hold');
		expect('confirmed' in body).toBe(false);
		await expect(
			submitNeedsOptionAnswer(deps, ask, { option: 3, confirmed: true })
		).rejects.toMatchObject({ code: 'INVALID_OPTION' });
		expect(seen).toHaveLength(1);
		expect(calls).toHaveLength(1);
	});
	test('missing step and coded step failures send nothing', async () => {
		const missing = depsWith({});
		await expect(
			submitNeedsOptionAnswer(missing.deps, ask, { option: 1, confirmed: true })
		).rejects.toMatchObject({ code: 'STEP_MISSING' });
		expect(missing.calls).toEqual([]);
		const failingStep: HubStepExecute = () => Promise.reject(codedError('CONFIRM_REQUIRED'));
		const failing = depsWith({ 'NeedsYouAnswerFactory::submit-answer': failingStep });
		const attempt = submitNeedsOptionAnswer(failing.deps, ask, { option: 1, confirmed: true });
		const error = await attempt.catch((caught) => caught);
		expect(error).toBeInstanceOf(NeedsLiveError);
		expect(error).toMatchObject({ code: 'STEP_FAILED' });
		expect((error as Error).message).toContain('CONFIRM_REQUIRED');
		expect(failing.calls).toEqual([]);
	});
});
describe('needs live other submission', () => {
	test('non-canonical step descriptors are refused and never sent', async () => {
		const badSteps: HubStepExecute[] = [
			async () => ({
				answerRequest: {
					method: 'POST',
					path: '/api/needs-you/item-1/answers',
					body: { kind: 'other' }
				}
			}),
			async (input) => ({
				answerRequest: {
					method: 'POST',
					path: needsAnswerPath,
					body: { id: input.answerId, kind: 'answer', text: 'Ship now' }
				}
			})
		];
		for (const step of badSteps) {
			const bad = depsWith({ 'NeedsYouAnswerFactory::submit-answer': step });
			await expect(
				submitNeedsOptionAnswer(bad.deps, ask, { option: 1, confirmed: true })
			).rejects.toMatchObject({ code: 'BAD_DESCRIPTOR' });
			expect(bad.calls).toEqual([]);
		}
	});
	test('other answer trims free text and sends no option or confirmed keys', async () => {
		const seen: Record<string, unknown>[] = [];
		const { deps, calls } = depsWith({
			'NeedsYouAnswerFactory::submit-other-answer': otherStepDouble(seen)
		});
		await needsOtherAction(deps, ask, '  because reasons  ')();
		expect(seen[0]).toMatchObject({ text: 'because reasons', answerId: fixedId });
		const body = calls[0]?.body as Record<string, unknown>;
		expect(body).toMatchObject({ kind: 'answer', text: 'because reasons', question: ask.question });
		expect('option' in body || 'confirmed' in body).toBe(false);
		for (const [text, code] of [
			['   ', 'MISSING_ANSWER'],
			['x'.repeat(2001), 'ANSWER_TOO_LONG']
		] as const)
			await expect(submitNeedsOtherAnswer(deps, ask, text)).rejects.toMatchObject({ code });
		expect(seen).toHaveLength(1);
		expect(calls).toHaveLength(1);
	});
});
