// @harness-uid u_sbz3zzk4fx
import { readFileSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { availableParallelism, loadavg } from 'node:os';
import type { IsolatedResult } from '../../src/utils/reports-media/run-isolated/runIsolated';

export const rootUnitTimeoutMs = 90 * 60_000;
const timeoutReporter = fileURLToPath(new URL('./checkTimeoutReporter.ts', import.meta.url));

export function scaledCheckTimeout(
	base: number,
	load: number = loadavg()[0] ?? 0,
	cores: number = availableParallelism()
): number {
	const ratio = Number.isFinite(load) && cores > 0 ? load / cores : 0;
	return Math.ceil(base * (1 + Math.max(0, Math.min(1, ratio - 0.5))));
}

export function withTimeoutReporter(args: string[]): string[] {
	if (args.some((arg) => arg.includes('--reporter'))) return args;
	const options = ['--reporter=default', `--reporter=${timeoutReporter}`];
	if (knownVitestArgs(args)) return [...args, ...options];
	if (
		args[0] === '/bin/sh' &&
		args[1] === '-c' &&
		args.length === 3 &&
		/^bun x (?:--no-install )?vitest run(?: [\w./:=@-]+)*$/.test(args[2]!)
	) {
		const quoted = options.map((arg) => "'" + arg.replaceAll("'", "'\\''") + "'");
		return [args[0], args[1], `${args[2]} ${quoted.join(' ')}`];
	}
	return args;
}

function knownVitestArgs(args: string[]): boolean {
	const prefix = args.slice(0, 5).join(' ');
	return (
		prefix === 'bun x --no-install vitest run' ||
		prefix.startsWith('bun x vitest run ') ||
		/^bun run test:e2e(?: --shard=\d+\/\d+)?$/.test(args.join(' '))
	);
}

export function classifyCheckTimeout(result: IsolatedResult, report?: string): IsolatedResult {
	try {
		if (
			result.status === 'failed' &&
			result.exitCode === 1 &&
			report &&
			readFileSync(report, 'utf8') === 'true'
		) {
			return { ...result, status: 'timeout' };
		}
	} catch {
		// An incomplete or missing report cannot establish a timeout-only test failure.
	} finally {
		if (report) rmSync(report, { force: true });
	}
	return result;
}

export function canRetryCheckTimeout(result: IsolatedResult): boolean {
	return result.status === 'timeout' && !hasUnsafeCheckCleanup(result);
}

export function hasUnsafeCheckCleanup(result: IsolatedResult): boolean {
	return Boolean(result.unknown || result.resisted || result.survivors.length);
}
