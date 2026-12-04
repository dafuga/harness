// @harness-uid u_whrkrbrb75
import { NativeInstallError } from './NativeInstallError';
import { spawn } from 'node:child_process';
import type { NativeInstallCommandResult } from './nativeInstallPlan.types';

/** Pass the acquired lock to activation processes so they retain it if their coordinator exits. */
export function runNativeInstallCommand(
	executable: string,
	args: string[],
	descriptor?: number
): Promise<NativeInstallCommandResult> {
	return new Promise((resolve, reject) => {
		const child = spawn(executable, args, {
			stdio:
				descriptor === undefined
					? ['ignore', 'pipe', 'pipe']
					: ['ignore', 'pipe', 'pipe', descriptor]
		});
		let stdout = '';
		let stderr = '';
		child.stdout?.setEncoding('utf8').on('data', (chunk: string) => {
			stdout += chunk;
		});
		child.stderr?.setEncoding('utf8').on('data', (chunk: string) => {
			stderr += chunk;
		});
		child.once('error', reject);
		child.once('close', (status, signal) => {
			if (status === 0) resolve({ stdout, stderr });
			else reject(new NativeInstallError(`${executable} failed (${signal ?? status}).`));
		});
	});
}
