// @harness-uid u_h2cj5iwl23
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { generatedContractTest } from './contractAssertionCases';
import { runTestFiles } from './stepAcceptance';
import { cleanDiagnostic } from './stepCheck';
import type { StepTaskOptions, StepTaskResult } from './stepTask';

/** A unit's contract test as proven against the existing code, before any new code was written. */
export interface FrozenTests {
	source: string;
	/** Names of the contract checks that passed against the existing code. */
	proven: string[];
}

const frozenPath = (directory: string, unit: string) => join(directory, 'frozen', unit + '.json');

export function saveFrozen(directory: string, unit: string, frozen: FrozenTests): void {
	mkdirSync(join(directory, 'frozen'), { recursive: true });
	writeFileSync(frozenPath(directory, unit), JSON.stringify(frozen, null, 1));
}

export function loadFrozen(directory: string | undefined, unit: string): FrozenTests | undefined {
	if (!directory || !existsSync(frozenPath(directory, unit))) return undefined;
	return JSON.parse(readFileSync(frozenPath(directory, unit), 'utf8')) as FrozenTests;
}

/**
 * Decide every frozen contract check against the code now on disk, with no model call: the test
 * file is the one proven on the existing code, so the implementer never writes its own proof.
 * A check that was never proven on the existing code is left out and reported as undecided.
 */
export function runFrozen(options: StepTaskOptions, frozen: FrozenTests): StepTaskResult {
	const { task, cwd } = options;
	const testPath = generatedContractTest(task.verificationFiles);
	if (!testPath) throw new Error('Frozen checks need a generated contract test.');
	writeFileSync(resolve(cwd, testPath), frozen.source);
	const run = runTestFiles(cwd, [testPath]);
	const results = new Map(run.tests.map((test) => [test.name, test]));
	const outcomes = frozen.proven.map((name) => {
		const result = results.get(name);
		const diagnostic = result
			? cleanDiagnostic(result.message, cwd)
			: 'The test file did not load:\n' + cleanDiagnostic(run.output.slice(-2_000), cwd);
		return {
			name,
			ok: result?.ok === true,
			attempts: 0,
			imports: [],
			body: bodyOf(frozen.source, name),
			diagnostic: result?.ok ? undefined : diagnostic,
			// The frozen test passed on the existing code, so a failure is the new code's.
			cause: result?.ok ? undefined : ('code' as const)
		};
	});
	return {
		source: frozen.source,
		draft: { imports: [], setup: '', bodies: new Map() },
		outcomes,
		failed: outcomes.filter((outcome) => !outcome.ok),
		calls: 0,
		costUsd: 0,
		inputTokens: 0,
		outputTokens: 0
	};
}

/** The text of one test in the frozen file, from its header to the next test header. */
function bodyOf(source: string, name: string): string {
	const start = source.indexOf('test(' + JSON.stringify(name));
	if (start < 0) return '';
	const next = source.indexOf('\ntest(', start + 1);
	return source.slice(start, next < 0 ? undefined : next).trim();
}
