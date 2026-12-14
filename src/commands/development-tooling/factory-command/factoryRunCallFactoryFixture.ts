// @harness-uid u_mxkjzo6o2w
import { buildSignedVisualFixture } from './factoryRunUiVisualFixture';
import { sanitizeSamplePersonNames } from './uiWiringStateFixturesValue';

function declaredPropNamesFromBundle(uiPartCode: unknown, target: string): Set<string> | undefined {
	if (typeof uiPartCode !== 'string') return undefined;
	try {
		const parsed = JSON.parse(uiPartCode) as { files?: Array<{ path?: string; content?: string }> };
		const file = parsed.files?.find((f) => f.path === target && typeof f.content === 'string');
		if (!file?.content) return undefined;
		const match = /let\s*\{([\s\S]*?)\}\s*(?::[\s\S]*?)?=\s*\$props\s*\(\s*\)/.exec(file.content);
		if (!match) return undefined;
		const names = new Set<string>();
		for (const part of match[1].split(',')) {
			const id = /^\s*([A-Za-z_$][\w$]*)/.exec(part)?.[1];
			if (id) names.add(id);
		}
		return names.size ? names : undefined;
	} catch {
		return undefined;
	}
}

function mergePageDeclaredProps(
	rawProps: Record<string, unknown>,
	fixtureProps: Record<string, unknown>,
	target: string,
	uiPartCode: unknown
): void {
	if (!target.includes('/pages/')) return;
	const declared = declaredPropNamesFromBundle(uiPartCode, target);
	if (!declared) return;
	for (const [compPath, compVal] of Object.entries(fixtureProps)) {
		if (compPath === target || !compVal || typeof compVal !== 'object' || Array.isArray(compVal)) continue;
		for (const [k, v] of Object.entries(compVal as Record<string, unknown>)) {
			if (declared.has(k) && !Object.hasOwn(rawProps, k)) rawProps[k] = v;
		}
	}
}

/** Build a signed populated visualFixture from approvedPlan.uiWiring.states so part-tester never mounts empty. */
export function populatedPartFixture(
	approvedPlan: unknown,
	part: unknown,
	target: unknown,
	planSha256: unknown,
	uiPartCode?: unknown
): { state: string; visualFixture: Record<string, unknown> } | undefined {
	if (typeof part !== 'string' || typeof target !== 'string' || typeof planSha256 !== 'string') return undefined;
	if (!approvedPlan || typeof approvedPlan !== 'object' || Array.isArray(approvedPlan)) return undefined;
	const planObj = approvedPlan as Record<string, unknown>;
	const wiring =
		planObj.uiWiring && typeof planObj.uiWiring === 'object' && !Array.isArray(planObj.uiWiring)
			? (planObj.uiWiring as Record<string, unknown>)
			: planObj;
	const states = Array.isArray(wiring.states) ? wiring.states : [];
	const entry = states.find(
		(s) => s && typeof s === 'object' && !Array.isArray(s) && (s as Record<string, unknown>).name === 'populated'
	) as Record<string, unknown> | undefined;
	const fixtureProps =
		entry?.fixtureProps && typeof entry.fixtureProps === 'object' && !Array.isArray(entry.fixtureProps)
			? (entry.fixtureProps as Record<string, unknown>)
			: undefined;
	const rawProps =
		fixtureProps?.[target] && typeof fixtureProps[target] === 'object' && !Array.isArray(fixtureProps[target])
			? ({ ...(fixtureProps[target] as Record<string, unknown>) } as Record<string, unknown>)
			: undefined;
	if (!entry || !rawProps) return undefined;
	if (fixtureProps) mergePageDeclaredProps(rawProps, fixtureProps, target, uiPartCode);
	const props = sanitizeSamplePersonNames(rawProps);
	const state = 'populated';
	return {
		state,
		visualFixture: buildSignedVisualFixture({ part, target, state, planSha256, props, entry }) as unknown as Record<string, unknown>
	};
}
