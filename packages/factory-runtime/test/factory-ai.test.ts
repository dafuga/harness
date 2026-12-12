import { readFileSync } from 'node:fs';
import { afterEach, expect, it, vi } from 'vitest';
import * as runtime from '../src/index';
import type { FactoryAiLog, FactoryAiScenario } from '../src/index';
import type { FactoryAiStep } from '../src/validators/factory-spec/FactorySpec.types';
import { FakeClock } from './support/factory-line/fakeClock';
import { aiStep, lineSpec } from './support/factory-line/lineSpec';

afterEach(() => vi.unstubAllGlobals());

function replay(scenario: FactoryAiScenario = 'success') {
	const clock = new FakeClock();
	const spec = lineSpec([
		aiStep('talk', 100, { id: 'talk', outputs: ['transcriptSummary', 'toolEvents'] }),
		{ id: 'sendGuardianSms', outsideActions: ['twilio:sms'] }
	]);
	spec.permissions = [{ action: 'twilio:sms', scope: 'family', limits: {} }];
	const step = spec.steps[0] as FactoryAiStep;
	step.mock = { mode: 'scripted-replay', fixture: 'sample', refusePaidCalls: true };
	Object.assign(step.ai, {
		model: 'grok-voice-realtime',
		fallbackOrder: ['gpt-realtime-mini'],
		tools: ['sendGuardianSms']
	});
	const sample = JSON.parse(
		readFileSync(new URL('../fixtures/sample-mom-conversation.json', import.meta.url), 'utf8')
	);
	const events: FactoryAiLog[] = [];
	const check = vi.fn((out: Record<string, unknown>) =>
		typeof out.transcriptSummary === 'string' && Array.isArray(out.toolEvents)
			? (true as const)
			: 'invalid summary'
	);
	const scriptedAi = {
		scenario,
		fixtures: { sample },
		prompts: { 'prompt.md': 'Ask about today.' },
		log: (row: FactoryAiLog) => events.push(row)
	};
	const bypass = vi.fn(() => ({ output: { transcriptSummary: 'bypass' } }));
	const start = () =>
		new runtime.FactoryLineRunner({
			spec,
			clock,
			scriptedAi,
			checks: { shape: check },
			steps: { talk: bypass, sendGuardianSms: () => undefined }
		}).start({ runId: 'conversation' });
	return { spec, step, sample, events, check, scriptedAi, bypass, start, clock };
}

it('replays the approved prompt and guards tools without network or provider calls', async () => {
	const network = vi.fn(() => {
		throw new Error('network');
	});
	vi.stubGlobal('fetch', network);
	vi.stubGlobal('WebSocket', network);
	const f = replay();
	const handle = f.start();
	const result = await handle.result;
	expect(result.data.transcriptSummary).toBe('All is well.');
	expect(handle.actionAudit).toMatchObject([
		{ tool: 'sendGuardianSms', result: 'allowed', reason: 'MOCK' }
	]);
	expect(f.events).toMatchObject([
		{ mode: 'MOCK', model: 'grok-voice-realtime' },
		{ mode: 'MOCK', call: f.sample.success[0].tools[0] }
	]);
	expect(f.check).toHaveBeenCalledOnce();
	expect(f.bypass).not.toHaveBeenCalled();
	expect(network).not.toHaveBeenCalled();
});

it('judges ordered tools, inputs and output shape independently of words', async () => {
	const f = replay();
	const result = await f.start().result;
	const calls = f.events.flatMap((row) => (row.call ? [row.call] : []));
	const expected = {
		tools: f.sample.success[0].tools,
		shape: { transcriptSummary: 'string', toolEvents: 'array' } as const
	};
	const judge = (tools = calls, data = result.data) =>
		runtime.judgeFactoryAi(tools, data, expected).map((row) => row.passed);
	expect(judge(calls, { ...result.data, transcriptSummary: 'Different wording' })).toEqual([
		true,
		true,
		true
	]);
	expect(judge([])).toEqual([false, false, true]);
	expect(judge([{ ...calls[0], input: { urgent: true } }])).toEqual([true, false, true]);
	expect(judge(calls, { transcriptSummary: 42 })).toEqual([true, true, false]);
});

it('ends on a guard refusal without fallback or retry', async () => {
	const f = replay('refusedAction');
	f.step.failurePolicy = 'retry:2';
	const handle = f.start();
	expect(await handle.result).toMatchObject({
		status: 'failed',
		error: expect.stringContaining('tool not declared')
	});
	expect(handle.actionAudit).toMatchObject([{ result: 'refused', mock: true }]);
	expect(f.events).toHaveLength(1);
});

it('charges failed models, falls back and records both rung receipts', async () => {
	const f = replay('modelFailure');
	const result = await f.start().result;
	expect(result.spentUsd).toBeCloseTo(0.09);
	expect(result.receipts.find((r) => r.stepId === 'talk')).toMatchObject({
		passedRungIndex: 1,
		rungHistory: [
			{ status: 'failed', costUsd: 0.04 },
			{ status: 'passed', costUsd: 0.05 }
		]
	});
});

it.each(['stop', 'continue'] as const)('applies %s after exhausting fallback', async (policy) => {
	const f = replay('modelFailure');
	f.step.failurePolicy = policy;
	f.sample.modelFailure[1] = { model: 'gpt-realtime-mini', error: 'offline', costUsd: 0 };
	const result = await f.start().result;
	expect(result.status).toBe(policy === 'stop' ? 'failed' : 'passed');
	expect(result.receipts.find((r) => r.stepId === 'talk')).toMatchObject({
		result: 'failed',
		error: 'offline'
	});
});

it.each(['perRunUsd', 'perMinuteUsd'] as const)('refuses before fallback at %s', async (limit) => {
	const f = replay('modelFailure');
	f.step.ai.spendCap[limit] = 0.08;
	expect(await f.start().result).toMatchObject({
		status: 'failed',
		spentUsd: 0.04,
		error: expect.stringContaining(limit)
	});
	expect(f.events).toHaveLength(1);
});

it('stops at one deadline across models and cancels pending work', async () => {
	const f = replay('modelFailure');
	for (const reply of f.sample.modelFailure) reply.delayMs = 60;
	const handle = f.start();
	await f.clock.advance(100);
	expect(await handle.result).toMatchObject({
		status: 'failed',
		error: expect.stringContaining('timed out')
	});
	expect(f.clock.pending()).toBe(0);
	expect(f.check).not.toHaveBeenCalled();
});

it('rejects malformed output through the declared validation check', async () => {
	const f = replay('modelFailure');
	f.sample.modelFailure[1].output = {};
	expect(await f.start().result).toMatchObject({ status: 'failed', error: 'invalid summary' });
});

it('requires all scenarios, approved prompt, validation and mock context', () => {
	const f = replay();
	f.spec.context.environment = 'live';
	expect(f.start).toThrow(/mock/i);
	f.spec.context.environment = 'mock';
	f.step.ai.validationCheck.name = 'toString';
	expect(f.start).toThrow(/check/i);
	f.step.ai.validationCheck.name = 'shape';
	f.step.ai.promptFile = 'unapproved';
	expect(f.start).toThrow(/prompt/i);
	f.step.ai.promptFile = 'prompt.md';
	delete f.sample.refusedAction;
	expect(f.start).toThrow(/fixture/i);
});
