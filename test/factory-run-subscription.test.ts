import { factoryCommandModel } from '../src/commands/development-tooling/factory-command/registerFactoryRun';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { MuseMetaAdapter } from '../packages/factory-runtime/src';
import {
	liveModelCaller,
	paidStepModel,
	runLedger
} from '../src/commands/development-tooling/factory-command/factoryRunModel';
import { factoryRepos } from './support/factories/factoryDesignRepo';

const repos = factoryRepos();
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

function subscription() {
	const root = repos.make('factory-subscription-');
	vi.spyOn(MuseMetaAdapter.prototype, 'callStructured').mockRejectedValue(
		new Error('paid Muse reached')
	);
	vi.stubEnv('PATH', root).stubEnv('HOME', root);
	for (const key of ['OPENAI_API_KEY', 'CODEX_API_KEY', 'OPENAI_BASE_URL', 'CODEX_HOME'])
		vi.stubEnv(key, 'synthetic');
	const set = (name: string, value: string) => writeFileSync(join(root, name), value);
	set('status', 'Logged in using ChatGPT');
	set('reply', '{"draft":"ready"}');
	set('calls', '');
	writeFileSync(
		join(root, 'codex'),
		`#!/bin/sh
[ -z "$OPENAI_API_KEY$CODEX_API_KEY$OPENAI_BASE_URL$CODEX_HOME" ] || exit 91
if [ "$1 $2" = "login status" ]; then /bin/cat "$HOME/status" >&2; exit 0; fi
echo "$@" >> "$HOME/calls"
/bin/cat > "$HOME/input"
case "$*" in *gpt-6-luna*) if [ -f "$HOME/fail" ]; then /bin/cat "$HOME/fail" >&2; exit 1; fi;; esac
if [ -f "$HOME/denied" ]; then echo "access denied" >&2; exit 1; fi
/bin/cat "$HOME/reply"
`,
		{ mode: 0o700 }
	);
	const read = (name: string) => readFileSync(join(root, name), 'utf8');
	return { root, caller: liveModelCaller(root, new MuseMetaAdapter()), read, set };
}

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
	await expect(caller(req)).resolves.toEqual(result);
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

const haiku = 'claude-haiku-5-5';
function claudeSubscription() {
	const mock = subscription();
	const keys =
		'ANTHROPIC_API_KEY ANTHROPIC_AUTH_TOKEN ANTHROPIC_BASE_URL CLAUDE_CODE_OAUTH_TOKEN CLAUDE_CODE_USE_BEDROCK';
	for (const key of keys.split(' ')) vi.stubEnv(key, 'synthetic');
	writeFileSync(
		join(mock.root, 'claude'),
		`#!/bin/sh
[ -z "$ANTHROPIC_API_KEY$ANTHROPIC_AUTH_TOKEN$ANTHROPIC_BASE_URL$CLAUDE_CODE_OAUTH_TOKEN$CLAUDE_CODE_USE_BEDROCK" ] || exit 92
if [ "$*" = "auth status --json" ]; then /bin/cat "$HOME/status"; exit 0; fi
echo "$@" >> "$HOME/calls"
/bin/cat > "$HOME/input"
/bin/cat "$HOME/reply"
`,
		{ mode: 0o700 }
	);
	const status = {
		loggedIn: true,
		authMethod: 'claude.ai',
		apiProvider: 'firstParty',
		subscriptionType: 'max'
	};
	mock.set('status', JSON.stringify(status));
	const result = '{"draft":"ready"}';
	mock.set(
		'reply',
		JSON.stringify({ type: 'result', subtype: 'success', is_error: false, result })
	);
	const request = {
		stepId: 'draft',
		model: haiku,
		effort: 'medium',
		maxBudgetUsd: 1,
		prompt: 'Review this',
		schema: z.object({ draft: z.string() }),
		images: ['aW1hZ2U=']
	};
	return { ...mock, status, request };
}

it('pins Claude Code Haiku and delivers the prompt and eye images with no paid environment', async () => {
	const { request, caller, read, set } = claudeSubscription();
	expect(factoryCommandModel({ model: haiku })).toBe(haiku + ':medium');
	await expect(caller(request)).resolves.toEqual({
		model: haiku,
		costUsd: 0,
		data: { draft: 'ready' }
	});
	expect(read('calls').trim().split('\n')).toHaveLength(1);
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
