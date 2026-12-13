// @harness-uid u_kw7hf3onif
import { toCamelCase, toKebabCase } from '../../../core/case';
import { resolveStepApiRequest } from './uiWiringApi';
import { discoverCatalog } from './uiWiringDiscovery';
import { collectComponents, STATE_TEMPLATES, SVELTE_PATH_RE, toSveltePath } from './uiWiringGuard';
import { inventoryItems, planningInventory } from './uiWiringInventory';
import { uiStates } from './uiWiringPlan';
import { matchFactory, selectOwner, tokens } from './uiWiringProposeMatch';
import { matchTypedEndpoint, typedCatalogue } from './uiWiringTypedBind';

const forbiddenProps = new Set(['constructor', 'prototype', '__proto__']);
const maxPropLength = 72;
const PROP_FALLBACK: Record<'action' | 'field' | 'route', string> = {
	action: 'onAction',
	field: 'value',
	route: 'goRoute'
};

function uniqueProp(
	used: Set<string>,
	component: string,
	raw: string,
	kind: 'action' | 'field' | 'route'
) {
	const fallback = PROP_FALLBACK[kind];
	const cleaned = toCamelCase(raw.replace(/[^A-Za-z0-9]+/g, ' ').trim());
	const rawBase = /^[A-Za-z_$]/.test(cleaned) ? cleaned : fallback;
	const limited = rawBase.length > maxPropLength ? rawBase.substring(0, maxPropLength) : rawBase;
	const base = forbiddenProps.has(limited) ? fallback : limited;
	let candidate = base;
	let n = 2;
	while (used.has(component + ' ' + candidate)) {
		candidate = base + String(n);
		n += 1;
	}
	used.add(component + ' ' + candidate);
	return candidate;
}

function assignComponent(
	item: { label: string; selector: string; component?: string },
	defaultComponent: string,
	candidates: string[],
	kind: 'page' | 'component'
): string {
	if (item.component && SVELTE_PATH_RE.test(item.component)) return item.component;
	if (item.component) return toSveltePath(item.component, 'component');
	if (kind === 'component' || !candidates.length) return defaultComponent;
	const itemTokens = new Set(tokens(item.label + ' ' + item.selector));
	let best = defaultComponent;
	let bestScore = 0;
	for (const comp of candidates) {
		const name =
			comp
				.split('/')
				.pop()
				?.replace(/\.svelte$/, '') ?? '';
		const score = tokens(name).filter((t) => itemTokens.has(t)).length;
		if (score > bestScore) {
			bestScore = score;
			best = comp;
		}
	}
	return best;
}

function proposeStates(target: string, kind: 'page' | 'component') {
	const subject = `${target || 'UI'} ${kind}`;
	return uiStates.map((name) => {
		const [when, shows] = STATE_TEMPLATES[name];
		return { name, when: when.replace('%s', subject), shows };
	});
}

function componentName(component: string): string {
	return (
		component
			.split('/')
			.at(-1)
			?.replace(/\.svelte$/, '') ?? ''
	);
}
function routeBinding(
	item: ReturnType<typeof inventoryItems>[number],
	component: string,
	prop: string
) {
	const route = item.route ?? '/' + toKebabCase(item.label || prop);
	return {
		...item,
		component,
		prop,
		factory: 'route',
		step: route,
		port: 'navigate',
		apiRequest: 'local only'
	};
}
function applyTypedCatalogue(context: {
	typed: ReturnType<typeof typedCatalogue>;
	kind: 'action' | 'field';
	owner: { factory: string; step: string; port: string };
	prop: string;
}) {
	const { typed, kind, owner, prop } = context;
	if (!typed) return null;
	if ('error' in typed)
		return {
			owner: { factory: 'unresolved', step: 'unresolved', port: 'unresolved' },
			apiRequest: 'unresolved'
		};
	const hit = matchTypedEndpoint(typed.catalogue, kind, [owner.port, prop]);
	if (hit === 'ambiguous')
		return {
			owner: { factory: 'unresolved', step: 'unresolved', port: 'unresolved' },
			apiRequest: 'unresolved'
		};
	return { owner, apiRequest: hit ? `${hit.method} ${hit.path}` : 'local only' };
}
function proposeBinding(
	item: ReturnType<typeof inventoryItems>[number],
	context: {
		kind: 'page' | 'component';
		target: string;
		defaultComponent: string;
		candidates: string[];
		discovered: ReturnType<typeof discoverCatalog>;
		typed: ReturnType<typeof typedCatalogue>;
		usedProps: Set<string>;
	}
) {
	const { kind, target, defaultComponent, candidates, discovered, typed, usedProps } = context;
	const component = assignComponent(item, defaultComponent, candidates, kind);
	const prop = uniqueProp(usedProps, component, item.label || item.selector, item.kind);
	if (item.kind === 'route') return routeBinding(item, component, prop);
	const elementText = `${item.label} ${item.selector} ${prop}`;
	const own = new Set(tokens(elementText));
	const ctx = new Set([...own, ...tokens(`${componentName(component)} ${target}`)]);
	const factoryOwner = matchFactory(discovered.factories, own, ctx, {
		kind: item.kind,
		elementText,
		target
	});
	const owner = selectOwner({
		factoryOwner,
		typed,
		endpoints: discovered.endpoints,
		own,
		kind: item.kind,
		prop,
		elementText,
		target
	});
	const typedResult = applyTypedCatalogue({ typed, kind: item.kind, owner, prop });
	if (typedResult)
		return { ...item, component, prop, ...typedResult.owner, apiRequest: typedResult.apiRequest };
	const apiRequest = resolveStepApiRequest(
		{ kind: item.kind, label: item.label, factory: owner.factory, step: owner.step },
		discovered
	);
	return { ...item, component, prop, ...owner, apiRequest };
}
export function proposeUiWiring(root: string, input: Record<string, unknown>) {
	const target = String(
		input['validated target name'] ?? input['target name'] ?? input.name ?? 'UI'
	);
	const kind: 'page' | 'component' = input.kind === 'component' ? 'component' : 'page';
	const explicit = typeof input.componentPath === 'string' ? input.componentPath : '';
	const defaultComp = toSveltePath(explicit || target, kind);
	const candidates = kind === 'page' ? collectComponents(input) : [];
	const discovered = discoverCatalog(root, input);
	const typed = typedCatalogue(root);
	const usedProps = new Set<string>();
	const context = {
		kind,
		target,
		defaultComponent: defaultComp,
		candidates,
		discovered,
		typed,
		usedProps
	};
	const bindings = inventoryItems(planningInventory(input)).map((item) =>
		proposeBinding(item, context)
	);
	return { bindings, states: proposeStates(target, kind) };
}
