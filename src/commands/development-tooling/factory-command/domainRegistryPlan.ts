// @harness-uid u_kw7hf3onif
import { correctDomainBindings, domainCommandIssues } from './domainRegistry';
import type { DomainBindingRow } from './domainRegistry.types';
import { collectionSpecFor } from './uiWiringCollectionSpecs';
import { resolveOwner } from './uiWiringRegistry';
import { typedBindingIssue, type HubRealTypesProjection } from './uiWiringTypedBind';

export interface ResolvedDomainBinding<T extends DomainBindingRow> {
	row: T;
	owner: ReturnType<typeof resolveOwner>;
	fallbackPreserved: boolean;
}

function preservesLiveEndpoint(original: DomainBindingRow, candidate: DomainBindingRow): boolean {
	if (!original.apiRequest || original.apiRequest === 'local only') return true;
	return candidate.apiRequest !== 'local only';
}

function canUseCanonical(
	root: string,
	original: DomainBindingRow,
	candidate: DomainBindingRow,
	catalogue: HubRealTypesProjection | null
): ReturnType<typeof resolveOwner> | null {
	if (candidate === original) return null;
	if (!preservesLiveEndpoint(original, candidate)) return null;
	if (catalogue && typedBindingIssue(catalogue, candidate) !== null) return null;
	try {
		return resolveOwner(root, candidate);
	} catch {
		return null;
	}
}

/**
 * Rewrite a binding row to its canonical domain step only when its API,
 * step and contract match on `root`, preserving live endpoints otherwise.
 */
export function resolveDomainBinding<T extends DomainBindingRow>(
	root: string,
	target: string,
	row: T,
	catalogue: HubRealTypesProjection | null
): ResolvedDomainBinding<T> {
	const candidate = correctDomainBindings(target, [row])[0] ?? row;
	const canonicalOwner = canUseCanonical(root, row, candidate, catalogue);
	if (canonicalOwner) return { row: candidate, owner: canonicalOwner, fallbackPreserved: false };
	return {
		row,
		owner: resolveOwner(root, row),
		fallbackPreserved: candidate !== row
	};
}

function specOwnedKeys(target: string): Set<string> {
	const spec = collectionSpecFor(target);
	if (!spec) return new Set();
	const keys = [`${spec.factory}/${spec.step}`];
	if (spec.count) keys.push(`${spec.count.factory}/${spec.count.step}`);
	for (const filter of spec.filters ?? []) keys.push(`${filter.factory}/${filter.step}`);
	if (spec.rowAction) keys.push(`${spec.rowAction.factory}/${spec.rowAction.step}`);
	return new Set(keys);
}

/**
 * Collect fail-closed domain issues for unmapped/sample steps while skipping
 * collection-spec-owned rows and intentionally preserved live fallbacks.
 */
export function collectDomainIssues(
	target: string,
	rows: readonly DomainBindingRow[],
	fallbackKeys: ReadonlySet<string>
): string[] {
	const owned = specOwnedKeys(target);
	const checked = rows.filter((r) => {
		const key = `${r.factory}/${r.step}`;
		return !owned.has(key) && !fallbackKeys.has(key);
	});
	return domainCommandIssues(target, checked);
}
