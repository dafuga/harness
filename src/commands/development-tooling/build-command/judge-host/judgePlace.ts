// @harness-uid u_kw7hf3onif
import { readFileSync } from 'node:fs';
import { hostname } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';
import { ExpectedCliError } from '../../../../core/errors';
import { buildMockSwitch } from '../../../../utils/agents-providers/buildMockSwitch';
import type { JudgeAway, JudgeCapture, JudgeSettings } from './judgeHost.types';
import { mockJudgeLink, sshJudgeLink } from './judgeLinks';

type Env = Record<string, string | undefined>;

/** Set on the judging host for what another computer handed it: that computer's name. */
export const handedFromName = 'HARNESS_JUDGE_HANDED_FROM';
/** MOCK only: a local folder that stands in for the judging host. */
export const mockHostName = 'HARNESS_JUDGE_MOCK_HOST';
/** MOCK only: the name this computer answers to. */
export const mockComputerName = 'HARNESS_JUDGE_MOCK_COMPUTER';

const text = z.string().min(1);
const ssh = z.object({ config: text, user: text.optional(), checkout: text, folder: text });
const file = z.object({ judging: z.object({ host: text, ssh: ssh.optional() }).optional() });

/** The judging host `harness.build.json` names; none for a project that names none. */
export function judgeSettings(repo: string): JudgeSettings | undefined {
	let saved: string;
	try {
		saved = readFileSync(join(repo, 'harness.build.json'), 'utf8');
	} catch {
		return undefined;
	}
	try {
		return file.parse(JSON.parse(saved)).judging;
	} catch (cause) {
		const said = cause instanceof Error ? cause.message : String(cause);
		throw new ExpectedCliError(`harness.build.json judging cannot be read: ${said}`);
	}
}

/** Whether this is a MOCK run, which never leaves the computer. Refused in production. */
function mocked(env: Env) {
	const rehearsal = env.HARNESS_BUILD_MOCK_RUNNER === '1';
	return buildMockSwitch(rehearsal || undefined, env);
}

/** This computer's short name. Only a MOCK run may answer to another. */
export function computerName(env: Env = process.env) {
	const named = mocked(env) ? env[mockComputerName] : undefined;
	return (named ?? hostname()).split('.')[0];
}

/** Where a judgement made now is captured. */
export function judgeCapture(env: Env = process.env): JudgeCapture {
	const from = env[handedFromName];
	return {
		computer: computerName(env),
		...(from ? { from } : {}),
		...(mocked(env) ? { mock: true as const } : {})
	};
}

/**
 * Where this run's pictures are judged. Undefined on the judging host, and for a project that
 * names none: they are judged here. Anywhere else, the way to hand them to that host, for no
 * other computer judges a picture. A MOCK run stays on its computer, offline, unless it names a
 * folder that stands in for the host.
 */
export function judgeAway(repo: string, env: Env = process.env): JudgeAway | undefined {
	const judging = judgeSettings(repo);
	if (!judging) return undefined;
	const from = computerName(env);
	if (from === judging.host) return undefined;
	if (env[handedFromName])
		throw new ExpectedCliError(
			`Judging was handed to ${judging.host}, but this computer is ${from}.`
		);
	const stand = mocked(env) ? env[mockHostName] : undefined;
	if (mocked(env) && !stand) {
		process.stderr.write(
			`MOCK: judging stays on ${from}; a real run hands it to ${judging.host}.\n`
		);
		return undefined;
	}
	const link = stand ? mockJudgeLink(stand, judging.host, env) : sshJudgeLink(judging, env);
	return { host: judging.host, from, link };
}
