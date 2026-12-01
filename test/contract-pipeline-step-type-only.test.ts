import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { typedStepCheck, typeOnlyUnit } from '../scripts/contract-pipeline/stepTypeCheck';
import { compileProof, typeOnlySource } from '../scripts/contract-pipeline/stepTypeOnly';

it('tells a file with only types from one with a runtime export', () => {
	expect(typeOnlySource('import type { A } from "./a";\nexport interface B { a: A }')).toBe(true);
	expect(typeOnlySource('export type C = "x" | "y";\nexport type { D } from "./d";')).toBe(true);
	expect(typeOnlySource('export type C = "x";\nexport const c: C = "x";')).toBe(false);
	expect(typeOnlySource('export enum E { a }')).toBe(false);
	expect(typeOnlySource('')).toBe(false);
});

function fixture(test: string, source = 'export interface Host { id: string; port: number }') {
	const cwd = mkdtempSync(join(tmpdir(), 'type-only-'));
	mkdirSync(join(cwd, 'pkg/src'), { recursive: true });
	mkdirSync(join(cwd, 'pkg/test'), { recursive: true });
	writeFileSync(join(cwd, 'pkg/tsconfig.json'), '{"compilerOptions":{"strict":true}}');
	writeFileSync(join(cwd, 'pkg/src/Host.types.ts'), source);
	writeFileSync(join(cwd, 'pkg/test/host.test.ts'), test);
	const report = join(cwd, 'tests.json');
	const green = { numFailedTests: 0, numFailedTestSuites: 0, numPassedTests: 1 };
	writeFileSync(report, JSON.stringify(green));
	const input = {
		cwd,
		workspace: 'pkg',
		sources: ['pkg/src/Host.types.ts'],
		test: 'pkg/test/host.test.ts',
		report
	};
	return { input, report };
}

const typed =
	'import type { Host } from "../src/Host.types";\nimport { helper } from "./missing-helper";\nexport const host: Host = { id: "a", port: 1 };\nhelper;';

it('accepts a type-only unit when its green test type-checks against the source', () => {
	expect(compileProof(fixture(typed).input)).toEqual({ ok: true });
});

it('refuses a test that breaks the types, skips the source or did not run green', () => {
	const wrong = fixture(typed.replace('port: 1', 'port: "1"'));
	expect(compileProof(wrong.input)?.reason).toContain('Type errors');
	const blind = fixture('export const host = { id: "a" };');
	expect(compileProof(blind.input)?.reason).toContain('never imports');
	const red = fixture(typed);
	writeFileSync(red.report, JSON.stringify({ numFailedTests: 1, numPassedTests: 1 }));
	expect(compileProof(red.input)?.reason).toContain('not green');
});

it('leaves a unit with runtime code to the coverage gate', () => {
	const runtime = fixture(
		typed,
		'export interface Host { id: string; port: number }\nexport const n = 1;'
	);
	expect(compileProof(runtime.input)).toBe(undefined);
});

it('shows a passing row its compiler error with the line, and leaves a failed run as it is', async () => {
	const wrong = fixture(typed.replace('port: 1', 'port: "1"')).input;
	const signal = new AbortController().signal;
	const green = () => Promise.resolve({ ok: true, diagnostic: '', durationMs: 1 });
	const refused = await typedStepCheck(green, wrong)(wrong.test, signal);
	expect(refused.ok).toBe(false);
	expect(refused.diagnostic).toContain("Type 'string' is not assignable to type 'number'.");
	expect(refused.diagnostic).toContain('At: export const host: Host = { id: "a", port: "1" };');
	const right = fixture(typed).input;
	expect((await typedStepCheck(green, right)(right.test, signal)).ok).toBe(true);
	const red = () => Promise.resolve({ ok: false, diagnostic: 'expected 1 to be 2', durationMs: 1 });
	expect((await typedStepCheck(red, wrong)(wrong.test, signal)).diagnostic).toBe(
		'expected 1 to be 2'
	);
});

it('type-checks rows only for a unit whose every source is type-only', () => {
	const { cwd, sources } = fixture(typed).input;
	expect(typeOnlyUnit(cwd, sources)).toBe(true);
	expect(typeOnlyUnit(cwd, [...sources, 'pkg/test/host.test.ts'])).toBe(false);
	expect(typeOnlyUnit(cwd, ['pkg/src/Missing.types.ts'])).toBe(false);
	expect(typeOnlyUnit(cwd, [])).toBe(false);
});
