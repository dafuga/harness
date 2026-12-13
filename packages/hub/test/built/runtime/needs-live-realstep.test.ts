import { expect, test } from 'vitest';
import {
	submitNeedsOptionAnswer,
	submitNeedsOtherAnswer
} from '../../../src/built/runtime/needsLiveSubmit';
import type {
	HomeOpenAsk,
	NeedsLiveSubmitDeps
} from '../../../src/built/runtime/needsLiveRuntime.types';
import type { HubStepExecute } from '../../../src/built/runtime/hubAssemblyRuntime.types';

// Real generated NeedsYouAnswerFactory steps through the live runtime. The
// invariant under test is version-independent: whatever the built steps
// return today, the runtime may only ever send the canonical answer request
// (POST /api/hub-home/chat, kind answer) or refuse and send nothing. The
// recording adapter stands in for the signed-in boundary; no live answer is
// submitted. If the built step modules are absent, this test passes vacuously
// and the boundary-double suite (needs-live-submit.test.ts) still covers the
// runtime contract.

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

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

async function loadStep(path: string, name: string): Promise<HubStepExecute | undefined> {
	try {
		const loaded: unknown = await import(path);
		if (isRecord(loaded) && typeof loaded[name] === 'function')
			return loaded[name] as HubStepExecute;
	} catch {
		return undefined;
	}
	return undefined;
}

test('real built factory steps can never make the runtime send a non-canonical request', async () => {
	const optionStep =
		(await loadStep(
			'../../../../../output/built-factories/NeedsYouAnswerFactory/steps/submit-answer/submit-answer',
			'executeSubmitAnswer'
		)) ??
		(await loadStep(
			'../../../../../output/built-factories/NeedsYouAnswerFactory/steps/submit-option-answer/submit-option-answer',
			'executeSubmitOptionAnswer'
		));
	const otherStep = await loadStep(
		'../../../../../output/built-factories/NeedsYouAnswerFactory/steps/submit-other-answer/submit-other-answer',
		'executeSubmitOtherAnswer'
	);
	if (!optionStep && !otherStep) return;
	const steps: Record<string, HubStepExecute> = {};
	if (optionStep) {
		steps['NeedsYouAnswerFactory::submit-answer'] = optionStep;
		steps['NeedsYouAnswerFactory::submit-option-answer'] = optionStep;
	}
	if (otherStep) steps['NeedsYouAnswerFactory::submit-other-answer'] = otherStep;
	const calls: { method: string; path: string; body?: unknown }[] = [];
	const deps: NeedsLiveSubmitDeps = {
		steps,
		adapter: {
			request: async (request) => {
				calls.push({ method: request.method, path: request.path, body: request.body });
				return { recorded: true };
			}
		}
	};
	if (optionStep)
		await submitNeedsOptionAnswer(deps, ask, { option: 2, confirmed: true }).catch(() => null);
	if (otherStep) await submitNeedsOtherAnswer(deps, ask, 'because reasons').catch(() => null);
	for (const call of calls) {
		expect(call.method).toBe('POST');
		expect(call.path).toBe('/api/hub-home/chat');
		expect(isRecord(call.body) && call.body.kind).toBe('answer');
	}
});
