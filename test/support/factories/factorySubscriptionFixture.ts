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
		'{"type":"system","subtype":"init"}\n' +
			JSON.stringify({
				duration_api_ms: 1,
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

/** A signed-in Muse CLI whose first reply fails validation. Claude and Codex only record a call. */
export function museSubscription(replies: [string, string]) {
	const mock = subscription();
	vi.stubEnv('META_API_KEY', 'synthetic');
	const script = (name: string, body: string) =>
		writeFileSync(join(mock.root, name), `#!/bin/sh\n${body}\n`, { mode: 0o700 });
	for (const name of ['claude', 'codex']) script(name, `echo ${name} >> "$HOME/other"; exit 1`);
	script(
		'muse',
		`[ -z "$META_API_KEY" ] || exit 93
echo "$@" >> "$HOME/calls"
for file; do :; done
/bin/cat "$file" > "$HOME/input"
if [ -f "$HOME/retried" ]; then /bin/cat "$HOME/second"; else : > "$HOME/retried"; /bin/cat "$HOME/first"; fi`
	);
	mock.set('first', replies[0]);
	mock.set('second', replies[1]);
	mock.set('other', '');
	return mock;
}
