// @harness-uid u_kw7hf3onif
import { toCamelCase, toKebabCase, toPascalCase } from '../../../core/case';
import { resolveStepApiRequest } from './uiWiringApi';
import { discoverCatalog, discoverComponents } from './uiWiringDiscovery';
import type { z } from 'zod';
import {
	canonicalSelectorId,
	STATE_TEMPLATES,
	SVELTE_PATH_RE,
	toSveltePath
} from './uiWiringGuard';
import { inventoryItems, planningInventory, rowOperations } from './uiWiringInventory';
import { matchEndpoint, matchFactory, wiringTokens } from './uiWiringMatch';
import { type proposal, uiStates } from './uiWiringPlan';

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

function namedOwner(component: string, candidates: string[]) {
	if (SVELTE_PATH_RE.test(component)) return component;
	const path = toSveltePath(component, 'component');
	const suffix = path.slice(path.lastIndexOf('/'));
	const matches = candidates.filter((candidate) => candidate.endsWith(suffix));
	return matches.length === 1 ? matches[0] : path;
}

function assignComponent(
	item: { label: string; selector: string; component?: string; listOwner?: string },
	defaultComponent: string,
	candidates: string[],
	kind: 'page' | 'component'
): string {
	if (item.component) return namedOwner(item.component, candidates);
	if (kind === 'component') return defaultComponent;
	if (item.listOwner) {
		const matches = candidates.filter((path) => path.endsWith('/' + item.listOwner + '.svelte'));
		if (matches.length === 1) return matches[0];
	}
	const itemTokens = new Set(wiringTokens(item.label + ' ' + item.selector));
	for (const tag of ['button', 'input', 'select', 'textarea', 'form', 'output', 'span', 'div'])
		itemTokens.delete(tag);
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

export function proposeUiWiring(root: string, input: Record<string, unknown>) {
	const target = String(
		input['validated target name'] ?? input['target name'] ?? input.name ?? 'UI'
	);
	const kind: 'page' | 'component' = input.kind === 'component' ? 'component' : 'page';
	const explicit = typeof input.componentPath === 'string' ? input.componentPath : '';
	const defaultComp = toSveltePath(explicit || target, kind);
	const items = inventoryItems(planningInventory(input));
	const candidates = kind === 'page' ? discoverComponents(root, input, items) : [];
	const discovered = discoverCatalog(root, input);
	const usedProps = new Set<string>();
	const bindings = items.map((item) => {
		const component = assignComponent(item, defaultComp, candidates, kind);
		const prop = uniqueProp(usedProps, component, item.label || item.selector, item.kind);
		const compName =
			component
				.split('/')
				.at(-1)
				?.replace(/\.svelte$/, '') ?? '';
		if (item.kind === 'route') {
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
	return { bindings, states: proposeStates(target, kind) };
}

function elementKey(b: { kind: string; selector: string }): string {
	const id = canonicalSelectorId(b.selector);
	const group = b.kind === 'field' ? 'field' : 'interactive';
	return id ? `${group} ${id}` : `${b.kind} ${b.selector}`;
}

type Binding = z.infer<typeof proposal>['bindings'][number];

function alignOwner(inferred: Binding, item?: Binding): Binding {
	if (!item) return inferred;
	if (item.list)
		return {
			...item,
			factory: inferred.factory,
			step: inferred.step,
			port: inferred.port,
			apiRequest: inferred.apiRequest
		};
	if (item.component.includes('/pages/')) return inferred;
	return { ...inferred, component: item.component, selector: item.selector };
}

function canonicalActions(rawBindings: Binding[], input: Record<string, unknown>) {
	const operations = rowOperations(planningInventory(input));
	return rawBindings.map((binding) => {
		if (binding.kind !== 'action') return binding;
		const op = operations.get(canonicalSelectorId(binding.selector) ?? binding.selector);
		return op ? { ...binding, selector: op.selector, label: op.label } : binding;
	});
}

export function mergeBindings(fallback: Binding[], raw: Binding[], input: Record<string, unknown>) {
	const rawBindings = canonicalActions(raw, input);
	const fallbackRoutes = fallback.filter((b) => b.kind === 'route');
	const fallbackOther = fallback.filter((b) => b.kind !== 'route');
	const lists = fallback.filter((b) => b.list);
	const required = new Map(fallback.map((b) => [elementKey(b), b]));
	const usedKeys = new Set<string>();
	const usedProps = new Set<string>();
	const bindings = [];
	for (const inferred of [...fallbackRoutes, ...rawBindings, ...fallbackOther]) {
		const elKey = elementKey(inferred);
		const item = required.get(elKey);
		if (!item && lists.some((list) => inferred.selector.startsWith(list.selector + ' '))) continue;
		const b = alignOwner(inferred, item);
		const propKey = `${b.component} ${b.prop}`;
		if (usedKeys.has(elKey) || usedProps.has(propKey)) continue;
		usedKeys.add(elKey);
		usedProps.add(propKey);
		bindings.push(b);
	}
	return bindings;
}
