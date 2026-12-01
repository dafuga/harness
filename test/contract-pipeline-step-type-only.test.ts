import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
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
