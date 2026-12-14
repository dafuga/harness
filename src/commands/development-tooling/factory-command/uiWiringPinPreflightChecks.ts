import { verifyUi } from './uiWiringSource';
import { resolveLockedChildSources } from './uiWiringSafeComponentHref';
import type { PinPreflightParams, PlanShape } from './uiWiringPinPreflight.types';

/** Refuse visual fixtureProps keys that are not demanded by plan bindings or contextProps. */
export function checkDemandedFixtureProps(plan: PlanShape): string[] {
	const out: string[] = [];
	const demandedByComp = new Map<string, Set<string>>();
	for (const b of plan.bindings ?? []) {
		const set = demandedByComp.get(b.component) ?? new Set<string>();
		set.add(b.prop);
		demandedByComp.set(b.component, set);
	}
	for (const cp of plan.contextProps ?? []) {
		const set = demandedByComp.get(cp.component) ?? new Set<string>();
		set.add(cp.prop);
		demandedByComp.set(cp.component, set);
	}
	const seen = new Set<string>();
	for (const st of plan.states ?? []) {
		if (st.notApplicable || !st.fixtureProps) continue;
		for (const [comp, props] of Object.entries(st.fixtureProps)) {
			const allowed = demandedByComp.get(comp) ?? new Set<string>();
			const isShell = comp.endsWith('Shell.svelte');
			for (const propName of Object.keys(props ?? {})) {
				if (allowed.has(propName)) continue;
				if (isShell && (propName === 'pathname' || propName === 'children')) continue;
				const k = `${comp}|${propName}`;
				if (seen.has(k)) continue;
				seen.add(k);
				out.push(
					`Undemanded fixtureProp "${propName}" on ${comp} (state="${st.name}"): not demanded by plan bindings or contextProps; add binding/contextProp or remove from fixtureProps`
				);
			}
		}
	}
	return out;
}

/** Run verifyUi on a pin's registered minimal sample when supplied or required. */
export function checkMinimalSamplePreflight(
	plan: PlanShape,
	params: PinPreflightParams,
	pinnedCatalogProps: ReadonlyMap<string, ReadonlySet<string>>,
	reusedPaths: ReadonlySet<string>,
	lockedSources?: ReadonlyMap<string, string>
): string[] {
	if (!params.minimalSample) {
		return params.requireMinimalSample
			? [`Missing minimal correct sample for pin "${params.page}" (no sample = no build)`]
			: [];
	}
	const mergedReused = new Set<string>([...reusedPaths, ...(params.minimalSample.reused ?? [])]);
	const roots = [params.workDir, params.root].filter((r): r is string => Boolean(r));
	const lockedChildSources = resolveLockedChildSources(mergedReused, lockedSources, roots);
	return verifyUi(
		{ ...plan, issues: [] } as unknown as Parameters<typeof verifyUi>[0],
		JSON.stringify({ files: params.minimalSample.files }),
		undefined,
		pinnedCatalogProps,
		mergedReused,
		lockedChildSources
	);
}
