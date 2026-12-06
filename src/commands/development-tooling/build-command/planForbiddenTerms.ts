// @harness-uid u_kw7hf3onif
import { ExpectedCliError } from '../../../core/errors';
import type { CheckInput } from './checkDesignPlan.types';
import { hasPairingNaming } from './designPageSimilarity';

/** Guidance line injected into plan stage prompts to prevent forbidden wording in planned names. */
export const forbiddenPlanTermsGuidance =
	'Never use forbidden "pairing" wording in any module, section, or component name (use "device code" or "sign-in code" instead).';

/** Pure: returns a fault message if any planned name uses forbidden "pairing" wording. */
export function forbiddenPlanNameFault(kind: string, names: string[]): string | undefined {
	const bad = names.filter((name) => hasPairingNaming(name, name));
	if (!bad.length) return undefined;
	const list = bad.map((name) => `"${name}"`).join(', ');
	return `Forbidden "pairing" naming in ${kind}: ${list}. Use "device code" or "sign-in code" instead (never "pairing").`;
}

/** Throws ExpectedCliError when a plan stage proposes any name using forbidden "pairing" wording. */
export function assertNoForbiddenPlanNames(kind: string, names: string[]): void {
	const fault = forbiddenPlanNameFault(kind, names);
	if (fault) throw new ExpectedCliError(fault);
}

/** Pure: checks all planned module, section, and shared component names for forbidden terms. */
export function planForbiddenTermsFault(
	plan: Pick<CheckInput, 'data' | 'main' | 'shared'>
): string | undefined {
	const dataNames = (plan.data as { name?: string }[]).map((d) => d?.name ?? '').filter(Boolean);
	const mainNames = plan.main.map((m) => m.name ?? m.image).filter(Boolean);
	const sharedNames = plan.shared.map((s) => s.name ?? s.image).filter(Boolean);
	return (
		forbiddenPlanNameFault('non-visual module', dataNames) ??
		forbiddenPlanNameFault('page section', mainNames) ??
		forbiddenPlanNameFault('shared component', sharedNames)
	);
}
