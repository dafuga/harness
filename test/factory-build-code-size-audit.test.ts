import { describe, expect, it } from 'vitest';

import {
	auditGeneratedSourceIssues,
	auditUiBundleCodeSizeIssues,
	codeSizePromptLine
} from '../src/commands/development-tooling/factory-command/factoryBuildCodeAudit';

const ROOT = process.cwd();

describe('factoryBuildCodeAudit: harness.audit.json code-size limits on generated files', () => {
	it('reports 0 findings for a clean file within all limits', () => {
		const clean = [
			'export function summarizeItems(items: readonly string[]): number {',
			'\tlet count = 0;',
			'\tfor (const item of items) {',
			'\t\tif (item.trim().length > 0) count += 1;',
			'\t}',
			'\treturn count;',
			'}',
			''
		].join('\n');
		expect(auditGeneratedSourceIssues(ROOT, 'src/sample/cleanStep.ts', clean)).toEqual([]);
	});

	it('reports file length, function length, complexity, nesting, and type-placement findings with file, function, and numbers', () => {
		const paddingLines = Array.from({ length: 170 }, (_, i) => `const pad${i} = ${i};`);
		const longFnBody = Array.from({ length: 42 }, (_, i) => `\t\t\t\t\tacc += ${i};`);
		const oversized = [
			'export interface InlineLeak {',
			'\tid: string;',
			'}',
			'export function oversizedStep(a: boolean, b: boolean, c: boolean, d: boolean, e: boolean): number {',
			'\tlet acc = 0;',
			'\tif (a) {',
			'\t\tif (b) {',
			'\t\t\tif (c) {',
			'\t\t\t\tif (d) {',
			'\t\t\t\t\tif (e) {',
			'\t\t\t\t\t\tacc += a && b ? 1 : 0;',
			'\t\t\t\t\t\tacc += c || d ? 2 : 0;',
			'\t\t\t\t\t\tacc += e && a ? 3 : 0;',
			'\t\t\t\t\t\tacc += b || c ? 4 : 0;',
			'\t\t\t\t\t\tacc += d && e ? 5 : 0;',
			...longFnBody,
			'\t\t\t\t\t}',
			'\t\t\t\t}',
			'\t\t\t}',
			'\t\t}',
			'\t}',
			'\treturn acc;',
			'}',
			...paddingLines,
			''
		].join('\n');

		const issues = auditGeneratedSourceIssues(ROOT, 'src/sample/oversizedStep.ts', oversized);
		expect(issues.some((i) => i.includes('[small-file]') && i.includes('220'))).toBe(true);
		expect(issues.some((i) => i.includes('[small-function]') && i.includes('(oversizedStep)') && i.includes('55'))).toBe(true);
		expect(issues.some((i) => i.includes('[max-complexity]') && i.includes('(oversizedStep)') && i.includes('10'))).toBe(true);
		expect(issues.some((i) => i.includes('[max-nesting]') && i.includes('(oversizedStep)') && i.includes('4'))).toBe(true);
		expect(issues.some((i) => i.includes('[separate-type-declarations]'))).toBe(true);

		const bundleIssues = auditUiBundleCodeSizeIssues(
			ROOT,
			JSON.stringify({ files: [{ path: 'src/sample/oversizedStep.ts', content: oversized }] })
		);
		expect(bundleIssues).toEqual(issues);
	});

	it('formats harness.audit.json limits into the builder prompt line', () => {
		const line = codeSizePromptLine(ROOT);
		expect(line).toContain('220');
		expect(line).toContain('55');
		expect(line).toContain('10');
		expect(line).toContain('4');
		expect(line).toContain('.types.ts');
	});
});
