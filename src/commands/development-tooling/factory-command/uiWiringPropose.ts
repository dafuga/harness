// @harness-uid u_kw7hf3onif
import { toCamelCase, toKebabCase, toPascalCase } from '../../../core/case';
import { resolveStepApiRequest } from './uiWiringApi';
import { discoverCatalog } from './uiWiringDiscovery';
import { collectComponents, STATE_TEMPLATES, SVELTE_PATH_RE, toSveltePath } from './uiWiringGuard';
import { inventoryItems, planningInventory } from './uiWiringInventory';
import {
	componentFields,
	projectFields,
	matchEndpoint,
	matchFactory,
	wiringTokens
} from './uiWiringMatch';
import { liveOwners } from './uiWiringRegistry';
import { uiStates } from './uiWiringPlan';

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
	const itemTokens = new Set(wiringTokens(item.label + ' ' + item.selector));
	let best = defaultComponent;
	let bestScore = 0;
	for (const comp of candidates) {
		const name =
			comp
				.split('/')
				.pop()
				?.replace(/\.svelte$/, '') ?? '';
		const score = wiringTokens(name).filter((t) => itemTokens.has(t)).length;
		if (score > bestScore) {
			bestScore = score;
			best = comp;
		}
	}
	return best;
}

function fallbackOwner(target: string, kind: 'action' | 'field', prop: string) {
	const domain = toPascalCase(target.replace(/[^A-Za-z0-9]+/g, ' ').trim()) || 'App';
	const factory = domain.endsWith('Factory') ? domain : domain + 'Factory';
	return {
		factory,
		step: `${kind === 'action' ? 'handle' : 'load'}-${toKebabCase(prop) || 'state'}`,
		port: prop
	};
}

function proposeStates(target: string, kind: 'page' | 'component') {
	const subject = `${target || 'UI'} ${kind}`;
	return uiStates.map((name) => {
		const [when, shows] = STATE_TEMPLATES[name];
		return { name, when: when.replace('%s', subject), shows };
	});
}

function context(root: string, input: Record<string, unknown>) {
	const target = String(
		input['validated target name'] ?? input['target name'] ?? input.name ?? 'UI'
	);
	const kind: 'page' | 'component' = input.kind === 'component' ? 'component' : 'page';
	const explicit = typeof input.componentPath === 'string' ? input.componentPath : '';
	const owners = liveOwners(root, target);
	const source = owners.find((o) => o.kind === 'live-action')?.path;
	const defaultComp = toSveltePath(
		explicit || (kind === 'component' ? (source ?? target) : target),
		kind
	);
	return { target, kind, defaultComp, owners };
}
export function proposeUiWiring(root: string, input: Record<string, unknown>) {
	const { target, kind, defaultComp, owners } = context(root, input);
	const candidates = kind === 'page' ? collectComponents(input) : [];
	const discovered = discoverCatalog(root, input);
	const project =
		/^Project(Factories|Detail)$/.test(target) &&
		owners.some((o) => o.name === '/projects/:id/parts');
	const componentInputs =
		kind === 'component' && owners.some((o) => o.kind === 'live-action')
			? componentFields(root, target, defaultComp)
			: [];
	const fields = project
		? projectFields(root, target, defaultComp, input.designRequirements)
		: componentInputs;
	const usedProps = new Set(fields.map((f) => f.component + ' ' + f.prop));
	const bindings = inventoryItems(planningInventory(input)).map((item) => {
		const component =
			owners.length && !item.component && item.kind !== 'field'
				? defaultComp
				: assignComponent(item, defaultComp, candidates, kind);
		const prop = uniqueProp(usedProps, component, item.label, item.kind);
		const compName =
			component
				.split('/')
				.at(-1)
				?.replace(/\.svelte$/, '') ?? '';
		const mapped = localBinding(item, component, prop, owners);
		if (mapped) return mapped;
		if (item.kind === 'route') throw Error('Missing route');
		const elementText = `${item.label} ${item.selector} ${prop}`;
		const own = new Set(wiringTokens(elementText));
		const ctx = new Set([...own, ...wiringTokens(`${compName} ${target}`)]);
		const owner =
			matchFactory(discovered.factories, own, ctx, { kind: item.kind, elementText, target }) ??
			matchEndpoint(discovered.endpoints, own, { kind: item.kind, prop, elementText, target }) ??
			fallbackOwner(target, item.kind, prop);
		const apiRequest = resolveStepApiRequest(
			{ kind: item.kind, label: item.label, factory: owner.factory, step: owner.step },
			discovered
		);
		return { ...item, component, prop, ...owner, apiRequest };
	});
	return { bindings: [...bindings, ...fields], states: proposeStates(target, kind) };
}

function localBinding(
	item: ReturnType<typeof inventoryItems>[number],
	component: string,
	prop: string,
	owners: ReturnType<typeof liveOwners>
) {
	if (item.kind === 'route') {
		const route = item.route ?? '/' + toKebabCase(item.label || prop);
		return {
			...item,
			component,
			prop,
			...(owners.some((o) => o.kind === 'live-route' && o.name === route)
				? { ownership: 'existing' }
				: {}),
			factory: 'route',
			step: route,
			port: 'navigate',
			apiRequest: 'local only'
		};
	}
	if (item.kind === 'action') {
		const base = { ...item, component, prop, factory: 'local', apiRequest: 'local only' };
		if (/^summary(?:[.#:]|$)/.test(item.selector))
			return { ...base, ownership: 'new', step: 'toggle', port: 'open' };
		const action = owners.find(
			(o) =>
				o.kind === 'live-action' &&
				o.name === 'close' &&
				/^button[.#]close(?:$|[.:-])/.test(item.selector) &&
				/^close\b/i.test(item.label)
		);
		if (action)
			return {
				...base,
				prop: action.name,
				ownership: 'existing',
				step: action.name,
				port: action.name
			};
	}
	return undefined;
}

export function hasLiveFields(
	bindings: ReturnType<typeof proposeUiWiring>['bindings'],
	target: string
) {
	return bindings.some(
		(b) =>
			b.step === 'route-param' ||
			(b.prop === 'view' && b.factory === 'ReadQuota' && target === 'HubQuotaRing')
	);
}
