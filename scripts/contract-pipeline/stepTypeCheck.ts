// @harness-uid u_h2cj5iwl23
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { StepCheck } from './stepCheck';
import { testTypeErrors, typeOnlySource } from './stepTypeOnly';

export interface TypedUnit {
	cwd: string;
	workspace: string;
	sources: string[];
}

/** True when every owned source is TypeScript with nothing left at run time. */
export function typeOnlyUnit(cwd: string, sources: string[]): boolean {
	return (
		sources.length > 0 &&
		sources.every((source) => {
			const path = resolve(cwd, source);
			return (
				/\.[cm]?tsx?$/.test(source) &&
				existsSync(path) &&
				typeOnlySource(readFileSync(path, 'utf8'))
			);
		})
	);
}

/** Told to the builder with every row of a type-only unit: the script does the compiling. */
export const typeOnlyNote =
	'This module exports only types, so nothing runs. Do not start tsc, the TypeScript API or a child process, and write no scratch file: once this test passes, the script itself compiles this test file against the real types, and that compile is the run the row names. Import the named types with `import type` from the owned source, declare each value the row lists as a typed constant (const event: RunEvent = { ... }), give every parameter a type, and assert fields read back from those constants. Where the row expects exit code 0, count the fields that differ from what you assigned and expect that count toBe(0).';

const refused =
	'The test passed its run, but the file does not type-check. This module exports only types, so it is accepted only when the test file compiles against the real types with no error. Keep every assertion and every locked value; change only what the compiler names:';

/**
 * A type-only unit is accepted by a whole-file type check. Each row is therefore type-checked as
 * soon as its own run passes, so the model is shown the compiler error while it can still correct
 * that row instead of the finished file being refused with no further ask.
 */
export function typedStepCheck(check: StepCheck, unit: TypedUnit): StepCheck {
	return async (file, signal) => {
		const result = await check(file, signal);
		if (!result.ok) return result;
		const { errors } = testTypeErrors({ ...unit, test: file });
		if (!errors.length) return result;
		return { ...result, ok: false, diagnostic: [refused, ...errors].join('\n').slice(0, 1_800) };
	};
}
