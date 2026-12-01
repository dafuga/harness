// @harness-uid u_h2cj5iwl23
import { rm, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { syntaxProblem } from './stepAssemble';
import type { StepCheck } from './stepCheck';

export interface ScratchOptions {
	cwd: string;
	testPath: string;
	check: StepCheck;
	signal: AbortSignal;
	record?: (event: Record<string, unknown>) => void;
}

/** Static checks first (cheap, exact), then one real run of the scratch file. */
export async function runScratch(
	options: ScratchOptions,
	step: string,
	render: () => string,
	verify?: (source: string) => void
): Promise<string | undefined> {
	const scratch = options.testPath.replace(/\.test\.ts$/, '.' + step + '.step.test.ts');
	try {
		const source = render();
		const syntax = syntaxProblem(source);
		if (syntax) return syntax;
		verify?.(source);
		await writeFile(resolve(options.cwd, scratch), source, 'utf8');
		const result = await options.check(scratch, options.signal);
		options.record?.({ event: 'step-check', step, ok: result.ok, durationMs: result.durationMs });
		return result.ok ? undefined : result.diagnostic;
	} catch (error) {
		options.signal.throwIfAborted();
		return 'Rejected before running: ' + (error instanceof Error ? error.message : 'invalid reply');
	} finally {
		await rm(resolve(options.cwd, scratch), { force: true });
	}
}
