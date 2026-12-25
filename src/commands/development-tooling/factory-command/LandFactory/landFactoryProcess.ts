import { execFile } from 'node:child_process';
import { promisify } from 'node:util';

const exec = promisify(execFile);

/** What a command printed, also when it fails. Running out of time is an error. */
export async function commandOutput(
	bin: string,
	args: string[],
	cwd: string,
	timeout: number,
	extra: Record<string, string> = {}
) {
	const env = { ...process.env, ...extra };
	const options = { cwd, timeout, env, maxBuffer: 64 * 1024 * 1024 };
	try {
		return { ok: true, text: (await exec(bin, args, options)).stdout };
	} catch (error) {
		const failed = error as { stdout?: string; stderr?: string; killed?: boolean };
		if (failed.killed) throw Error('The run was cancelled at its time limit');
		return { ok: false, text: (failed.stdout ?? '') + (failed.stderr ?? '') };
	}
}
