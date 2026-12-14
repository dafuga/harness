// @harness-uid u_huqz3rk432
import { basename } from 'node:path';
import { ExpectedCliError } from '../../core/errors';
import type { BuildMockEnv as Env } from './buildMockSwitch.types';

/** The environment name of the one mock switch shared by design, plan and build. */
export const buildMockName = 'HARNESS_BUILD_MOCK';

function productionReason(env: Env) {
	const named = ['NODE_ENV', 'HARNESS_ENVIRONMENT', 'HARNESS_HUB_ENV'];
	const found = named.find((name) => env[name] === 'production');
	return found && found + ' is production';
}

/**
 * @pure Whether mock mode is on: `--mock` was asked or HARNESS_BUILD_MOCK=1. Throws when it is
 * on in production, so a production process never runs on recorded replies.
 */
export function buildMockSwitch(asked: boolean | undefined, env: Env): boolean {
	const on = asked === true || env[buildMockName] === '1';
	const reason = on ? productionReason(env) : undefined;
	if (reason) throw new ExpectedCliError(`MOCK mode is refused in production (${reason}).`);
	return on;
}

/**
 * @pure Why a paid provider command may not start, or undefined when it may: while the switch is
 * on, every provider CLI is refused before it is spawned, so mock mode spends nothing.
 */
export function paidCallRefusal(command: readonly string[], env: Env): string | undefined {
	if (env[buildMockName] !== '1') return undefined;
	const program = basename(command[0] ?? 'provider');
	return `MOCK mode refused a paid ${program} call; no model is called. Unset ${buildMockName} for a real run.`;
}
