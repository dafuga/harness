import { vi } from 'vitest';
import { liveModelCaller } from '../../../src/commands/development-tooling/factory-command/factoryRunModel';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { MuseMetaAdapter } from '../../../packages/factory-runtime/src';
import { factoryRepos } from './factoryDesignRepo';

export const repos = factoryRepos();
export function subscription() {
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
case "$*" in *--json*) ;; *) exit 95;; esac
"${process.execPath}" -e 'console.log(JSON.stringify({type:"item.completed",item:{type:"agent_message",text:require("fs").readFileSync(process.env.HOME+"/reply","utf8")}}))'
echo '{"type":"turn.completed","usage":{"input_tokens":100,"cached_input_tokens":75,"output_tokens":11}}'
`,
		{ mode: 0o700 }
	);
	const read = (name: string) => readFileSync(join(root, name), 'utf8');
	return { root, caller: liveModelCaller(root, new MuseMetaAdapter()), read, set };
}

export const haiku = 'claude-haiku-5-5';
export function claudeSubscription() {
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
		JSON.stringify({
			type: 'result',
			subtype: 'success',
			is_error: false,
			result,
			usage: {
				input_tokens: 20,
				cache_read_input_tokens: 30,
				cache_creation_input_tokens: 5,
				output_tokens: 7
			}
		})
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

export function hydrogenFixture() {
	const fixture = subscription();
	const model = 'gemini-4-hydrogen';
	const request = {
		model,
		stepId: 'infer-data',
		effort: 'medium',
		maxBudgetUsd: 1,
		prompt: 'Private plan',
		schema: z.object({ draft: z.string() }),
		onUsage: vi.fn()
	};
	vi.stubEnv('GEMINI_API_KEY', 'synthetic').stubEnv('GOOGLE_API_KEY', 'synthetic');
	writeFileSync(
		join(fixture.root, 'agy'),
		`#!/bin/sh
[ -z "$GOOGLE_API_KEY$GEMINI_API_KEY$OPENAI_API_KEY" ] || exit 1
echo "$@" >> "$HOME/agy-calls"
/bin/cat > "$HOME/input"
if [ -f artboard.png ]; then
 echo "$PWD/artboard.png" > "$HOME/image-path"
 /usr/bin/base64 -i artboard.png | /usr/bin/tr -d '\\n' > "$HOME/pixels"
fi
/bin/cat "$HOME/reply"
`,
		{ mode: 0o700 }
	);
	const tool = (Path: string) =>
		JSON.stringify({
			event: 'step_update',
			step_update: {
				step_type: 'tool',
				state: 'DONE',
				tool_name: 'read_file',
				tool_info: { parameters: { Path } }
			}
		});
	const init = JSON.stringify({ event: 'init', init: { model: model + '-medium' } });
	const result = JSON.stringify({
		event: 'result',
		result: { status: 'SUCCESS', response: '{"draft":"ready"}' }
	});
	const png =
		'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=';
	const boards = ['desktop', 'tablet', 'mobile'].map((id) => ({ id, png }));
	const multi = {
		prompt: 'Review',
		facts: { 'artboard captures': boards, 'rendered artboard': boards[0] }
	};
	return { ...fixture, model, request, tool, init, result, multi, png };
}
