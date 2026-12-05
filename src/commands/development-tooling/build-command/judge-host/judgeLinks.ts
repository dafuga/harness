// @harness-uid u_kw7hf3onif
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { BoundedCommandAdapter } from '../../../../adapters/execution-runtimes/BoundedCommandAdapter';
import { ExpectedCliError } from '../../../../core/errors';
import type { JudgeLink, JudgeSettings, JudgeSsh } from './judgeHost.types';

type Env = Record<string, string | undefined>;

const output = 256 * 1024 * 1024;

/** Pure: one word of a shell command, taken literally. */
export const quoted = (word: string) => `'${word.replaceAll("'", `'\\''`)}'`;

const sshOptions = (config: string) => [
	...['-F', config, '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=20']
];

/** The settings of the way there, with the config file as this computer names it. */
function reachable(judging: JudgeSettings, env: Env): JudgeSsh {
	const only = `Pictures are judged only on ${judging.host}`;
	if (!judging.ssh)
		throw new ExpectedCliError(`${only}, and harness.build.json judging.ssh says no way there.`);
	const config = judging.ssh.config.replace(/^~(?=\/)/, env.HOME ?? '~');
	if (!existsSync(config))
		throw new ExpectedCliError(
			`${only}, and this computer has no way there: ${config} is missing.`
		);
	return { ...judging.ssh, config };
}

/** The real way to the judging host: SSH by the config the project names, no agent forwarded. */
export function sshJudgeLink(judging: JudgeSettings, env: Env): JudgeLink {
	const { config, user, checkout, folder } = reachable(judging, env);
	const as = user ? `sudo -u ${quoted(user)} -H ` : '';
	return {
		folder,
		checkout,
		push: {
			repository: `${judging.host}:${folder}/repo.git`,
			args: user ? [`--receive-pack=sudo -u ${user} -H git-receive-pack`] : [],
			env: { GIT_SSH_COMMAND: ['ssh', ...sshOptions(config).map(quoted)].join(' ') }
		},
		run: (script, input, timeoutMs) =>
			new BoundedCommandAdapter().run(
				'ssh',
				[...sshOptions(config), judging.host, `${as}bash -c ${quoted(script)}`],
				{ input, timeoutMs, maxBuffer: output }
			)
	};
}

/**
 * MOCK: a local folder stands in for the judging host. The same scripts run there in bash, and
 * what they run answers to the host's name. Nothing leaves this computer and no model is called.
 */
export function mockJudgeLink(folder: string, host: string, env: Env): JudgeLink {
	const given = {
		...{ PATH: env.PATH, HOME: env.HOME, TMPDIR: env.TMPDIR },
		LD_LIBRARY_PATH: env.LD_LIBRARY_PATH,
		HARNESS_BUILD_MOCK: '1',
		HARNESS_BUILD_MOCK_RUNNER: env.HARNESS_BUILD_MOCK_RUNNER,
		HARNESS_BUILD_MOCK_EYE: env.HARNESS_BUILD_MOCK_EYE,
		HARNESS_JUDGE_MOCK_COMPUTER: host
	};
	process.stderr.write(`MOCK: ${folder} stands in for the judging host ${host}.\n`);
	return {
		folder,
		push: { repository: join(folder, 'repo.git'), args: [], env: {} },
		run: (script, input, timeoutMs) =>
			new BoundedCommandAdapter().run('bash', ['-c', script], {
				...{ env: given, input, timeoutMs },
				maxBuffer: output
			})
	};
}
