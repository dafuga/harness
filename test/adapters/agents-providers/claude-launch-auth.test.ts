import { chmodSync, mkdirSync, writeFileSync } from 'node:fs';
import { userInfo } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, test, vi } from 'vitest';
import { z } from 'zod';
import { structuredDesignCall } from '../../../src/adapters/agents-providers/module-task-runner-adapter/structuredDesignCall';
import { claudeSignedIn } from '../../../src/commands/development-tooling/build-command/part-tester/partEyeSignIn';
import { withTempDir } from '../../support/temporary';

vi.mock(
	'../../../src/adapters/agents-providers/module-task-runner-adapter/ProviderRequestGate',
	() => ({
		ProviderRequestGate: class {
			readonly origin = 'http://127.0.0.1:1';
			async close() {}
		}
	})
);

const account = userInfo().username;
const saved = {
	PATH: process.env.PATH,
	HOME: process.env.HOME,
	USER: process.env.USER,
	LOGNAME: process.env.LOGNAME,
	CLAUDE_CONFIG_DIR: process.env.CLAUDE_CONFIG_DIR
};

afterEach(() => {
	for (const [key, value] of Object.entries(saved)) {
		if (value === undefined) delete process.env[key];
		else process.env[key] = value;
	}
});

/**
 * Simulates macOS Claude Keychain auth:
 * - fails auth when USER is absent or CLAUDE_CONFIG_DIR equals $HOME/.claude
 * - succeeds for both `auth status` and `-p` structured design calls otherwise
 */
function writeMacClaudeFixture(root: string) {
	const home = join(root, 'home');
	const localBin = join(home, '.local/bin');
	const trackerTools = join(root, 'tracker-native/tools');
	mkdirSync(localBin, { recursive: true });
	mkdirSync(trackerTools, { recursive: true });

	const realClaude = join(localBin, 'claude');
	writeFileSync(
		realClaude,
		`#!/bin/sh
default_dir="$HOME/.claude"
bad_dir=0
case "\${CLAUDE_CONFIG_DIR:-}" in
  "$default_dir"|"$default_dir/") bad_dir=1 ;;
esac
authed=1
if [ "$bad_dir" = 1 ] || [ -z "\${USER:-}" ] || [ "$USER" != "${account}" ]; then
  authed=0
fi
if [ "\${1:-}" = "auth" ] && [ "\${2:-}" = "status" ]; then
  if [ "$authed" = 1 ]; then
    printf '{"loggedIn":true,"authMethod":"claude.ai"}\\n'
    exit 0
  fi
  printf '{"loggedIn":false,"authMethod":"none"}\\n'
  exit 1
fi
if [ "$authed" = 0 ]; then
  printf '{"type":"result","is_error":true,"result":"Not logged in · Please run /login"}\\n'
  exit 1
fi
printf '{"type":"system","subtype":"init","model":"claude-haiku-5-5"}\\n'
printf '{"type":"result","is_error":false,"structured_output":{"ok":true},"total_cost_usd":0.01,"modelUsage":{"claude-haiku-5-5":{}}}\\n'
exit 0
`
	);
	chmodSync(realClaude, 0o755);

	const wrapper = join(trackerTools, 'claude');
	writeFileSync(
		wrapper,
		`#!/bin/sh
export CLAUDE_CONFIG_DIR=${home}/.claude
exec ${realClaude} "$@"
`
	);
	chmodSync(wrapper, 0o755);

	return { home, localBin, trackerTools, realClaude };
}

const request = {
	model: 'claude-haiku-5-5',
	effort: 'low' as const,
	budget: 0.1,
	schema: z.object({ ok: z.boolean() }),
	prompt: 'Respond ok'
};

describe('Claude launch auth in design/plan/build commands', () => {
	test('unwraps tracker tools/claude default CLAUDE_CONFIG_DIR wrapper and restores USER', () =>
		withTempDir('claude-launch-auth-', async (root) => {
			const { home, trackerTools } = writeMacClaudeFixture(root);
			process.env.PATH = `${trackerTools}:/usr/bin:/bin`;
			process.env.HOME = home;
			delete process.env.USER;
			delete process.env.LOGNAME;
			delete process.env.CLAUDE_CONFIG_DIR;

			const result = await structuredDesignCall(root, request);
			expect(result.data).toEqual({ ok: true });
		}));

	test('restores USER/LOGNAME when absent in a tracker session without wrapper', () =>
		withTempDir('claude-launch-auth-', async (root) => {
			const { home, localBin } = writeMacClaudeFixture(root);
			process.env.PATH = `${localBin}:/usr/bin:/bin`;
			process.env.HOME = home;
			delete process.env.USER;
			delete process.env.LOGNAME;
			process.env.CLAUDE_CONFIG_DIR = `${home}/.claude`;

			const result = await structuredDesignCall(root, request);
			expect(result.data).toEqual({ ok: true });
		}));

	test('falls back to ~/.local/bin/claude when claude is absent from PATH', () =>
		withTempDir('claude-launch-auth-', async (root) => {
			const { home } = writeMacClaudeFixture(root);
			process.env.PATH = '/usr/bin:/bin';
			process.env.HOME = home;
			delete process.env.USER;
			delete process.env.LOGNAME;

			const result = await structuredDesignCall(root, request);
			expect(result.data).toEqual({ ok: true });
		}));

	test('claudeSignedIn unwraps default CLAUDE_CONFIG_DIR wrapper', () =>
		withTempDir('claude-launch-auth-', async (root) => {
			const { home, trackerTools } = writeMacClaudeFixture(root);
			const signedIn = await claudeSignedIn({
				PATH: `${trackerTools}:/usr/bin:/bin`,
				HOME: home,
				TMPDIR: root
			});
			expect(signedIn).toBe(true);
		}));
});
