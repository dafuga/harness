// @harness-uid u_rblde7idlt
import type { RegisterState } from './captureStateSpecs.types';
import type { ContractStateEntry } from './captureStateTypes';
import type { LockedRow } from './shadowTypes';

const SPEC_REASON = 'Unknown state name: no matching contract prop or explicit fixture.';
const ROW_REASON = 'Unknown state name: no matching contract prop or structured row fixture.';

export function registerSpecStates(spec: Record<string, unknown>, register: RegisterState): void {
	for (const item of Array.isArray(spec.states) ? spec.states : []) {
		if (typeof item === 'string') {
			register(item.trim(), {}, SPEC_REASON);
		} else if (typeof item === 'object' && item !== null) {
			const rec = item as Partial<ContractStateEntry> & { id?: string; name?: string };
			register(String(rec.id ?? rec.name ?? '').trim(), rec, SPEC_REASON);
		}
	}
}

function rowFixture(row: LockedRow): Partial<ContractStateEntry> {
	return {
		props: row.browser?.props ?? row.ssr?.props,
		snippets: row.browser?.snippets ?? row.ssr?.snippets,
		callbacks: row.browser?.callbacks,
		returns: row.browser?.returns,
		bindings: row.browser?.bindings,
		path: row.browser?.path,
		routes: row.browser?.routes,
		actions: row.browser?.actions
	};
}

export function registerRowStates(spec: Record<string, unknown>, register: RegisterState): void {
	for (const row of Array.isArray(spec.exampleTests) ? (spec.exampleTests as LockedRow[]) : []) {
		const id = (row.state ?? (row.kind === 'state' ? row.caseId : undefined))?.trim() ?? '';
		register(id, rowFixture(row), ROW_REASON);
	}
}
