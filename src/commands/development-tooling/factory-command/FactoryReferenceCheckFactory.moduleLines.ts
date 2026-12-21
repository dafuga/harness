import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { basename, join, relative } from 'node:path';
import {
	moduleLineOf,
	moduleOrderProblem
} from '../../../../packages/factory-runtime/src/workflows/factory-line/modules/moduleOrder';
import type { FactoryRefFinding, FactoryReferenceCheckResult } from './factoryReferenceCli';

/** What there is to report when no design source names a factory. */
export function emptyResult(
	phase: FactoryReferenceCheckResult['phase']
): FactoryReferenceCheckResult {
	const summary = `Factory reference check (${phase}): PASSED — 0 error(s), 0 warning(s)`;
	const none = { checkedSources: [], checkedPages: [], checkedFactories: [] };
	return { valid: true, phase, ...none, errors: [], warnings: [], findings: [], summary };
}

/** Hub files that reach data or the outside through a shared module before any guard. */
export function moduleLineFindings(root: string): FactoryRefFinding[] {
	const source = join(root, 'packages/hub/src');
	if (!existsSync(source)) return [];
	return readdirSync(source, { recursive: true, encoding: 'utf8' })
		.filter((file) => file.endsWith('.ts') && !file.endsWith('.d.ts'))
		.sort()
		.flatMap((file) => {
			const path = join(source, file);
			const problem = moduleOrderProblem(moduleLineOf(readFileSync(path, 'utf8')));
			if (!problem) return [];
			const factory = basename(path, '.ts');
			return [
				{
					code: 'unsafe-module-line',
					severity: 'error' as const,
					factory,
					source: relative(root, path),
					message: `${factory}: ${problem}`
				}
			];
		});
}

export function withModuleLines(
	root: string,
	result: FactoryReferenceCheckResult
): FactoryReferenceCheckResult {
	const found = moduleLineFindings(root);
	if (!found.length) return result;
	const lines = found.map((finding) => `- [${finding.code}] ${finding.message}`);
	return {
		...result,
		valid: false,
		errors: [...result.errors, ...found],
		findings: [...result.findings, ...found],
		summary: [result.summary, 'FAILED: shared module order', ...lines].join('\n')
	};
}
