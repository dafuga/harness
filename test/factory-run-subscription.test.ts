import { existsSync } from 'node:fs';
import {
	repos,
	hydrogenFixture,
	haiku,
	subscription,
	claudeSubscription
} from './support/factories/factorySubscriptionFixture';
import { factoryCommandModel } from '../src/commands/development-tooling/factory-command/registerFactoryRun';
import { afterEach, expect, it, vi } from 'vitest';
import { z } from 'zod';
import {
	paidStepModel,
	runLedger
} from '../src/commands/development-tooling/factory-command/factoryRunModel';
afterEach(() => {
	vi.unstubAllEnvs();
	vi.restoreAllMocks();
	repos.cleanup();
});

vi.mock('../src/adapters/agents-providers/module-task-runner-adapter/structuredDesignCall', () => ({
	structuredDesignCall: async () => {
		throw new Error('paid Claude reached');
	}
}));

it('uses only forced ChatGPT for Luna and legacy requests, with a single Terra low fallback', async () => {
	const { caller, read, set } = subscription();
	const req = {
		stepId: 'draft',
		model: 'gpt-6-luna',
		effort: 'medium',
		maxBudgetUsd: 1,
		prompt: 'User prompt',
		schema: z.object({ draft: z.string() })
	};
	const result = { model: req.model, data: { draft: 'ready' }, costUsd: 0 };
	const onUsage = vi.fn();
	await expect(caller({ ...req, onUsage })).resolves.toEqual(result);
	expect(onUsage).toHaveBeenCalledWith(req.model, {
		inputTokens: 100,
		cachedInputTokens: 75,
		outputTokens: 11
	});
	await expect(caller({ ...req, model: 'claude-legacy' })).resolves.toEqual(result);
	await expect(caller({ ...req, model: 'muse-ember-1.1' })).resolves.toEqual(result);
	set('fail', 'model is unavailable');
	await expect(caller(req)).resolves.toEqual({ ...result, model: 'gpt-6.1-terra' });
	const calls = read('calls').trim().split('\n');
	expect(calls).toHaveLength(5);
	for (const [i, args] of calls.entries()) {
		expect(args).toContain(i === 4 ? 'gpt-6.1-terra' : 'gpt-6-luna');
		expect(args).toContain(
			i === 4 ? 'model_reasoning_effort="low"' : 'model_reasoning_effort="medium"'
		);
		expect(args).toContain('forced_login_method="chatgpt"');
		expect(args).toContain('model_provider="openai"');
		expect(args).toContain('--ignore-user-config');
		expect(args).toContain('--sandbox read-only');
		expect(args).toContain('--ephemeral');
		expect(args).not.toContain(req.prompt);
	}
	set('reply', '{"draft":false}');
	await expect(caller(req)).rejects.toMatchObject({ code: 'E_MODEL_OUTPUT' });
	set('fail', 'unauthorized private diagnostic');
	await expect(caller(req)).rejects.toMatchObject({
		code: 'E_MODEL_EXEC',
		message: expect.not.stringContaining('private')
	});
	set('status', 'Logged in using an API key');
	await expect(caller(req)).rejects.toMatchObject({ code: 'E_MODEL_AUTH' });
	expect(read('calls').trim().split('\n')).toHaveLength(8);
});

it('preserves raw text, system instructions and facts on an unpinned live step without paid calls', async () => {
	const { caller, read, set } = subscription();
	const spec = { name: 'UIDesignFactory', steps: [] };
	const tally = { paidCalls: 0, costUsd: 0, modelCalls: 0, actions: [] };
	const model = paidStepModel({ spec, ledger: runLedger(spec), caller, tally }, { id: 'redraw' });
	set('reply', '<html>Design</html>');
	await expect(
		model({
			systemPrompt: 'Raw HTML only',
			prompt: 'Fix layout',
			facts: { artboard: 'phone' },
			outputMode: 'text'
		})
	).resolves.toBe('<html>Design</html>');
	expect(read('calls')).toContain('gpt-6-luna');
	for (const text of ['Raw HTML only', 'Fix layout', 'phone'])
		expect(read('input')).toContain(text);
	expect(tally).toMatchObject({ costUsd: 0, paidCalls: 0 });
});
it('fails closed on missing login, malformed output and exhausted subscription models', async () => {
	const { caller, read, set } = subscription();
	const request = {
		stepId: 'draft',
		model: 'gpt-6-luna',
		effort: 'medium',
		maxBudgetUsd: 1,
		prompt: 'Write a draft',
		schema: z.object({ draft: z.string() })
	};
	set('status', '');
	await expect(caller(request)).rejects.toMatchObject({ code: 'E_MODEL_AUTH' });
	expect(read('calls')).toBe('');
	set('status', 'Logged in using ChatGPT');
	set('reply', 'not JSON');
	await expect(caller(request)).rejects.toMatchObject({ code: 'E_MODEL_OUTPUT' });
	set('fail', 'model is unavailable');
	set('denied', 'yes');
	await expect(caller(request)).rejects.toMatchObject({ code: 'E_MODEL_EXEC' });
	expect(read('calls').trim().split('\n')).toHaveLength(3);
	vi.stubEnv('PATH', '/nonexistent');
	await expect(caller(request)).rejects.toMatchObject({ code: 'E_MODEL_AUTH' });
});

it('pins Claude Code Haiku and delivers the prompt and eye images with no paid environment', async () => {
	const { request, caller, read, set } = claudeSubscription();
	expect(factoryCommandModel({ model: haiku })).toBe(haiku + ':medium');
	const onUsage = vi.fn();
	await expect(caller({ ...request, onUsage })).resolves.toEqual({
		model: haiku,
		costUsd: 0,
		data: { draft: 'ready' }
	});
	expect(read('calls').trim().split('\n')).toHaveLength(1);
	expect(onUsage).toHaveBeenCalledWith(haiku, {
		inputTokens: 55,
		cachedInputTokens: 30,
		outputTokens: 7
	});
	expect(read('calls')).toContain('-p --model ' + haiku);
	expect(read('calls')).toContain('--strict-mcp-config');
	set('reply', '{}');
	await expect(caller(request)).rejects.toMatchObject({ code: 'E_MODEL_OUTPUT' });
	expect(JSON.parse(read('input')).message.content).toEqual([
		{ type: 'text', text: expect.stringContaining('Review this') },
		{ type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'aW1hZ2U=' } }
	]);
});
it('refuses invalid Claude logins before inference and never falls through to Codex', async () => {
	const { request, status, caller, read, set } = claudeSubscription();
	for (const login of [
		{ loggedIn: false },
		{ authMethod: 'api_key' },
		{ subscriptionType: null },
		{ apiProvider: 'bedrock' },
		{ apiKeySource: 'ANTHROPIC_API_KEY' }
	]) {
		set('status', JSON.stringify({ ...status, ...login }));
		await expect(caller(request)).rejects.toMatchObject({ code: 'E_MODEL_AUTH' });
	}
	set('status', 'not JSON');
	await expect(caller(request)).rejects.toMatchObject({ code: 'E_MODEL_AUTH' });
	expect(read('calls')).toBe('');
});
it('stops on Claude usage limits without retry or private output', async () => {
	const { request, caller, read, set } = claudeSubscription();
	set('reply', JSON.stringify({ is_error: true, result: 'Weekly usage limit reached private' }));
	await expect(caller(request)).rejects.toMatchObject({
		code: 'E_MODEL_LIMIT',
		message: expect.not.stringContaining('private')
	});
	expect(read('calls').trim().split('\n')).toHaveLength(1);
});

it('pins Hydrogen medium with credits disabled and refuses substitution or fallback', async () => {
	const { caller, read, set, request, model, tool } = hydrogenFixture();
	const init = JSON.stringify({ event: 'init', init: { model: model + '-medium' } });
	const result = JSON.stringify({
		event: 'result',
		result: { status: 'SUCCESS', response: '{"draft":"ready"}' }
	});
	set('reply', init + '\n' + result);
	await expect(caller(request)).resolves.toMatchObject({
		model,
		costUsd: 0,
		data: { draft: 'ready' }
	});
	expect(read('agy-calls')).toContain('--model gemini-4-hydrogen-medium');
	expect(read('agy-calls')).toContain('"useG1Credits":false');
	expect(read('agy-calls')).not.toContain(request.prompt);
	expect(read('input')).toContain(request.prompt);
	expect(request.onUsage).toHaveBeenCalledWith(model, expect.any(Object));
	const spec = { name: 'UIPlanFactory', steps: [] };
	const tally = { paidCalls: 0, costUsd: 0, modelCalls: 0, actions: [] };
	const step = { id: 'review-crops', outputs: ['draft'] };
	const review = paidStepModel(
		{ spec, caller, tally, ledger: runLedger(spec) },
		step,
		{ model, effort: 'medium' },
		{ draft: 'ok' }
	);
	const png =
		'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=';
	const input = { prompt: 'Review', facts: { 'rendered artboard': { png } } };
	await expect(review(input)).rejects.toMatchObject({ code: 'E_MODEL_OUTPUT' });
	set('reply', [init, tool('other.png'), result].join('\n'));
	await expect(review(input)).rejects.toMatchObject({ code: 'E_MODEL_OUTPUT' });
	set('reply', [init, tool('artboard.png'), result].join('\n'));
	await expect(review(input)).resolves.toEqual({ draft: 'ready' });
	expect(read('pixels')).toBe(png);
	expect(read('input')).not.toContain(png);
	expect(existsSync(read('image-path').trim())).toBe(false);
	const boards = ['desktop', 'tablet', 'mobile'].map((id) => ({ id, png }));
	const multi = { prompt: 'Review', facts: { 'artboard captures': boards, 'rendered artboard': boards[0] } };
	await expect(review(multi)).rejects.toMatchObject({ code: 'E_MODEL_OUTPUT' });
	const reads = [init, tool('artboard.png'), tool('artboard-2.png')];
	set('reply', [...reads, tool('artboard-2.png'), result].join('\n'));
	await expect(review(multi)).rejects.toMatchObject({ code: 'E_MODEL_OUTPUT' });
	set('reply', [...reads, tool('artboard-3.png'), result].join('\n'));
	await expect(review(multi)).resolves.toEqual({ draft: 'ready' });
	expect(read('input')).not.toContain(png);
	expect(read('input')).toContain('mobile');
	for (const bad of [
		init.replace('medium', 'high') + '\n' + result,
		result,
		'private error',
		init + '\n' + result.replace('SUCCESS', 'FAILED')
	]) {
		set('reply', bad);
		await expect(caller(request)).rejects.toMatchObject({ code: 'E_MODEL_OUTPUT' });
	}
	await expect(caller({ ...request, effort: 'high' })).rejects.toMatchObject({
		code: 'E_MODEL_EXEC'
	});
	expect(read('calls')).toBe('');
});
