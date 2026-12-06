// @harness-uid u_b4uzqkb2i6
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { BoundedCommandAdapter } from '../../../adapters/execution-runtimes/BoundedCommandAdapter';

const formattableExtension = /\.(?:[cm]?[jt]sx?|json|md|css|scss|html|svelte|ya?ml)$/i;
const formatTimeoutMs = 30_000;

/** Best-effort Prettier pass on in-scope changed files before running a declared task check. */
export async function formatTaskWrites(
	cwd: string,
	changedFiles: readonly string[],
	signal: AbortSignal
): Promise<boolean> {
	if (signal.aborted || !changedFiles.length) return false;
	const prettier = join(cwd, 'node_modules', '.bin', 'prettier');
	if (!existsSync(prettier)) return false;
	const targets = changedFiles.filter(
		(file) => formattableExtension.test(file) && existsSync(resolve(cwd, file))
	);
	if (!targets.length) return false;
	try {
		const { code } = await new BoundedCommandAdapter().run(
			prettier,
			['--write', '--ignore-unknown', ...targets],
			{ cwd, signal, timeoutMs: formatTimeoutMs, maxBuffer: 512 * 1024 }
		);
		return code === 0;
	} catch {
		return false;
	}
}
