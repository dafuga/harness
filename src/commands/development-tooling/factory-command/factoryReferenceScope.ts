import { runFactoryReferenceCheck } from './factoryReferenceCli';
import type { FactoryRefFinding, FactoryReferenceCheckResult } from './factoryReferenceCli';
import { ExpectedCliError } from '../../../core/errors';
import type { FactoryPhase } from './factoryReferenceScope.types';

/** @pure True when a finding blocks planning or building the named factory in this phase. */
function blocksFactory(finding: FactoryRefFinding, name: string, phase: FactoryPhase): boolean {
	if (finding.factory !== name) return false;
	// Building the factory is what clears its own missing-built finding.
	return !(finding.code === 'missing-built-factory' && phase !== 'build-end');
}

/**
 * @pure Narrows a repo-wide factory reference check to the factory being planned or built,
 * so unrelated page or factory findings cannot deadlock `harness plan/build factory`.
 */
export function scopeFactoryReferenceCheck(
	result: FactoryReferenceCheckResult,
	name: string,
	phase: FactoryPhase
): FactoryReferenceCheckResult {
	const errors = result.errors.filter((f) => blocksFactory(f, name, phase));
	const elsewhere = result.errors.length - errors.length;
	const head = `Factory reference check (${phase}) for ${name}: `;
	const note = elsewhere ? ` ${elsewhere} finding(s) elsewhere in the repo do not block it.` : '';
	const summary = errors.length
		? head +
			`FAILED — ${errors.length} error(s).${note}\n` +
			errors.map((f) => `- [${f.code}] ${f.message}`).join('\n')
		: head + 'passed.' + note;
	return { ...result, valid: errors.length === 0, errors, summary };
}

/** Runs the factory reference check for one factory and stops the run on its own findings. */
export async function checkFactoryReferences(
	root: string,
	name: string,
	phase: FactoryPhase
): Promise<FactoryReferenceCheckResult> {
	const result = scopeFactoryReferenceCheck(
		await runFactoryReferenceCheck({ root, phase }),
		name,
		phase
	);
	if (!result.valid) throw new ExpectedCliError(result.summary);
	return result;
}
