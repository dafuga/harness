// @harness-uid u_sn4b2lu5cc
import { execFile } from 'node:child_process';

/**
 * Run a host command with the account's own environment and nothing inherited from a caller: a
 * tmux server started here passes it to the Chief of Staff.
 */
export function cosHostCommand(
	account: { home: string },
	command: string[],
	signal: AbortSignal
): Promise<{ code: number; stdout: string; stderr: string }> {
	const { home } = account;
	const [executable, ...args] = command;
	const { USER = '', LOGNAME = USER, TMUX_TMPDIR } = process.env;
	const env = {
		HOME: home,
		USER,
		LOGNAME,
		SHELL: process.env.SHELL ?? (process.platform === 'darwin' ? '/bin/zsh' : '/bin/sh'),
		PATH: `${home}/.local/bin:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin`,
		LANG: 'en_US.UTF-8',
		TERM: 'xterm-256color',
		...(TMUX_TMPDIR && { TMUX_TMPDIR })
	};
	const options = { env, cwd: '/', signal, timeout: 30_000, maxBuffer: 16 * 1024 * 1024 };
	return new Promise((resolve, reject) => {
		execFile(executable, args, options, (error, stdout, stderr) => {
			// A command that exits non-zero answers with its code; one that never ran is an error.
			const code = error ? error.code : 0;
			if (typeof code === 'number') resolve({ code, stdout, stderr });
			else reject(error ?? new DOMException('The host command did not run', 'OperationError'));
		});
	});
}
