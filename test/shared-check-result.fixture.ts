import type { ChildProcessByStdio } from 'node:child_process';
import { performance } from 'node:perf_hooks';
import type { Readable } from 'node:stream';
import type { Measurement } from './shared-checks.test.types';

export function readCheckResult(
	child: ChildProcessByStdio<null, Readable, Readable>,
	started: number
): Promise<Measurement> {
	return new Promise((resolve, reject) => {
		let stdout = '',
			stderr = '';
		const timeout = setTimeout(() => child.kill('SIGTERM'), 55_000);
		child.stdout.on('data', (chunk) => {
			stdout += String(chunk);
		});
		child.stderr.on('data', (chunk) => {
			stderr += String(chunk);
		});
		child.on('error', (error) => {
			clearTimeout(timeout);
			reject(error);
		});
		child.on('close', (code) => {
			clearTimeout(timeout);
			try {
				resolve({
					code,
					result: JSON.parse(stdout),
					wallMs: Math.round(performance.now() - started)
				});
			} catch {
				reject(new Error(`Check command exited ${code}: ${stderr}\n${stdout}`));
			}
		});
	});
}
