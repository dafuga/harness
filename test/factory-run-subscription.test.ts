import { decodeMuseReply } from '../src/commands/development-tooling/factory-command/factoryRunMuse';
import {
	loadRunStep,
	readRunSpec
} from '../src/commands/development-tooling/factory-command/factoryRunLoad';
import {
	repos,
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
	set('fail', 'model is unavailable');
	await expect(caller(req)).resolves.toEqual({ ...result, model: 'gpt-6.1-terra' });
	const calls = read('calls').trim().split('\n');
	expect(calls).toHaveLength(4);
	for (const [i, args] of calls.entries()) {
		expect(args).toContain(i === 3 ? 'gpt-6.1-terra' : 'gpt-6-luna');
		expect(args).toContain(
			i === 3 ? 'model_reasoning_effort="low"' : 'model_reasoning_effort="medium"'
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
	expect(read('calls').trim().split('\n')).toHaveLength(7);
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
	expect(read('calls')).toContain(
		'--input-format stream-json --output-format stream-json --verbose'
	);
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

it('decodes a structured Muse file bundle through the built code-part step', async () => {
	const spec = readRunSpec(process.cwd(), 'UIBuildFactory');
	const step = spec.steps.find((s) => s.id === 'code-part')!;
	const loaded = await loadRunStep('output/built-factories/UIBuildFactory/steps', step);
	const bundle = {
		files: [{ path: 'src/ListRow.svelte', content: '<p title="row">Line one\nLine two</p>' }]
	};
	const key = 'ui-part-code';
	const caller = paidStepModel(
		{
			spec,
			ledger: runLedger(spec),
			tally: { paidCalls: 0, costUsd: 0, modelCalls: 0, actions: [] },
			caller: async (request) => {
				expect(request.prompt).not.toContain('mockBuild');
				expect(request.prompt).toContain('files');
				expect(request.prompt).toContain('data-part');
				expect(request.prompt).toContain('src/ListRow.svelte');
				const decode = (value: unknown) =>
					decodeMuseReply(request, JSON.stringify({ [key]: value }));
				for (const bad of [
					'<p>bare</p>',
					{ files: [] },
					{ files: [{ path: 'missing' }] },
					{ ...bundle, extra: true }
				])
					expect(() => decode(bad)).toThrow();
				const data = decode(bundle);
				expect(decode(JSON.stringify(bundle))).toEqual(data);
				return { model: request.model, costUsd: 0, data };
			}
		},
		step,
		{ model: 'muse-ember-1.1', effort: 'max' },
		loaded.model?.reply
	);
	const target = { part: 'ListRow', path: bundle.files[0].path };
	const input = { 'wave-work': {}, 'prepared-targets': [target], 'judge-rows': [target] };
	await expect(loaded.fn(input, { model: caller })).resolves.toEqual({
		[key]: JSON.stringify(bundle)
	});
});
