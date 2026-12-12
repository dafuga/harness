import { existsSync, readFileSync, writeFileSync } from 'node:fs';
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
previous=""
for arg in "$@"; do
  if [ "$previous" = "--output-last-message" ]; then answer="$arg"; fi
  if [ "$previous" = "-i" ]; then
    /bin/cat "$arg" >> "$HOME/attached" || exit 92
    echo "$arg" >> "$HOME/paths"
  fi
  previous="$arg"
done
/bin/cat > "$HOME/input"
case "$*" in *gpt-6-luna*) if [ -f "$HOME/fail" ]; then /bin/cat "$HOME/fail" >&2; exit 1; fi;; esac
/bin/cat "$HOME/reply" > "$answer" || exit 93
echo '{"type":"turn.completed"}'
`,
		{ mode: 0o700 }
	);
	const read = (name: string) => readFileSync(join(root, name), 'utf8');
	return { caller: liveModelCaller(root, new MuseMetaAdapter()), read, set, root };
}

it('uses forced ChatGPT once per request with Terra only when selected', async () => {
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
	await expect(caller({ ...req, model: 'claude-haiku-5-5' })).resolves.toEqual(result);
	await expect(caller({ ...req, model: 'muse-ember-1.1' })).resolves.toEqual(result);
	set('fail', 'model is unavailable');
	await expect(caller(req)).rejects.toMatchObject({ code: 'E_MODEL_EXEC' });
	const model = 'gpt-6.1-terra';
	await expect(caller({ ...req, model })).resolves.toEqual({ ...result, model });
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
	await expect(caller({ ...req, model })).rejects.toMatchObject({ code: 'E_MODEL_OUTPUT' });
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
it('fails closed on missing login, malformed output and an unavailable model', async () => {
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
	await expect(caller(request)).rejects.toMatchObject({ code: 'E_MODEL_EXEC' });
	expect(read('calls').trim().split('\n')).toHaveLength(2);
	vi.stubEnv('PATH', '/nonexistent');
	await expect(caller(request)).rejects.toMatchObject({ code: 'E_MODEL_AUTH' });
});

it('sends each selected artboard once, keeps geometry and removes temporary images on failure', async () => {
	const { caller, read, set, root } = subscription();
	const spec = { name: 'UIPlanFactory', steps: [] };
	const tally = { paidCalls: 0, costUsd: 0, modelCalls: 0, actions: [] };
	const ctx = { spec, ledger: runLedger(spec), caller, tally };
	const png =
		'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
	const board = { id: 'hero', width: 1440, png };
	const facts = {
		'DOM element inventory': [{ selector: '.title' }],
		'rendered artboard': board,
		'artboard context': [board, board],
		'layout crops': Array(3000).fill(board),
		'earlier approved board': board,
		'union bounding box crops': [{ x: 7, width: 620 }],
		'step-receipts': [{ secretMarker: 'omit-me' }]
	};
	const before = JSON.stringify(facts);
	const steps = [
		['plan-sections', 'artboard context'],
		['select-and-crop', 'rendered artboard'],
		['review-crops', 'rendered artboard'],
		['plan-change-fit', 'earlier approved board']
	];
	for (const [id, key] of steps) {
		const inputs = [key, 'DOM element inventory', 'union bounding box crops'];
		const model = paidStepModel(ctx, { id, inputs, outputs: ['draft'] });
		await model({ prompt: 'Check crops', facts });
		const input = read('input');
		expect(input.length).toBeLessThan(2000);
		expect(input).not.toContain('iVBOR');
		expect(input).not.toContain('omit-me');
		for (const marker of ['.title', '1440', '620', 'image 1']) expect(input).toContain(marker);
	}
	const model = paidStepModel(ctx, { id: 'review-crops', inputs: ['rendered artboard'] });
	set('fail', 'ERROR: context length exceeded private diagnostic');
	await expect(model({ prompt: 'Check', facts })).rejects.toMatchObject({
		code: 'E_MODEL_EXEC',
		message: expect.stringMatching(/input limit.*bytes/)
	});
	const paths = read('paths').trim().split('\n');
	expect(paths).toHaveLength(5);
	expect(paths.some((path) => existsSync(path))).toBe(false);
	expect(readFileSync(join(root, 'attached'))).toEqual(
		Buffer.concat(paths.map(() => Buffer.from(png, 'base64')))
	);
	expect(JSON.stringify(facts) === before).toBe(true);
});

it('keeps the existing inline inventory once and reports bounded transport diagnostics', async () => {
	const { caller, read, set } = subscription();
	const spec = { name: 'UIPlanFactory', steps: [] };
	const tally = { paidCalls: 0, costUsd: 0, modelCalls: 0, actions: [] };
	const ctx = { spec, ledger: runLedger(spec), caller, tally };
	const model = paidStepModel(ctx, { id: 'infer-data', outputs: ['draft'] });
	const dom = [{ selector: '.notice' }];
	const prompt = 'Infer data\nDOM element inventory:\n' + JSON.stringify(dom);
	const facts = { 'DOM element inventory': dom, 'artboard captures': ['omitted'] };
	await model({ prompt, facts });
	expect(read('input').split('.notice')).toHaveLength(2);
	expect(read('input')).not.toContain('omitted');
	set('fail', 'ERROR: stream disconnected private diagnostic');
	await expect(model({ prompt, facts })).rejects.toMatchObject({
		code: 'E_MODEL_EXEC',
		message: expect.stringMatching(/connection.*bytes/)
	});
	expect(read('calls').trim().split('\n')).toHaveLength(2);
});
