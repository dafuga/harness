// @harness-uid u_vg2si7dyao
import { execFileSync } from 'node:child_process';

export function runCommand(
	command: string,
	args: string[],
	timeout = 15_000
): { ok: boolean; stdout: string } {
	try {
		const stdout = execFileSync(command, args, {
			encoding: 'utf8',
			timeout,
			maxBuffer: 32 * 1024 * 1024,
			stdio: ['ignore', 'pipe', 'pipe']
		});
		return { ok: true, stdout };
	} catch {
		return { ok: false, stdout: '' };
	}
}
