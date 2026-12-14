// @harness-uid u_kw7hf3onif
import { toCamelCase, toKebabCase, toPascalCase } from '../../../core/case';
import { resolveStepApiRequest } from './uiWiringApi';
import {
	discoverCatalog,
	endpointToFactoryStep,
	type DiscoveredEndpoint,
	type DiscoveredFactory
} from './uiWiringDiscovery';
import {
	collectComponents,
	isDestructiveStepMatch,
	isEligibleFactoryPort,
	isMetaFactory,
	STATE_TEMPLATES,
	SVELTE_PATH_RE,
	toSveltePath
} from './uiWiringGuard';
import { inventoryItems, planningInventory, rebindComponentPath } from './uiWiringInventory';
import { uiStates } from './uiWiringPlan';
import { feedbackWidgetStates, isFeedbackWidgetTarget } from './uiWiringFeedbackStates';
import { componentPropTypes, matchTypedEndpoint, typedCatalogue } from './uiWiringTypedBind';

const forbiddenProps = new Set(['constructor', 'prototype', '__proto__']);
const maxPropLength = 72;
const PROP_FALLBACK: Record<'action' | 'field' | 'route', string> = {
	action: 'onAction',
	field: 'value',
	route: 'goRoute'
};

function tokens(text: string): string[] {
	return text
		.replace(/([a-z0-9])([A-Z])/g, '$1 $2')
		.toLowerCase()
		.split(/[^a-z0-9]+/)
		.filter((t) => t.length > 1);
}

const SELECTOR_TAG_RE = /^(?:button|textarea|input|select|a|div|span|section|form)(?=[.#[\s]|$)/i;
const UTILITY_TOKENS = new Set(['btn', 'pg', 'ny', 'hx', 'ex', 'el', 'ctl', 'ctrl']);

export function semanticPropBase(raw: string, kind: 'action' | 'field' | 'route'): string {
	const fallback = PROP_FALLBACK[kind];
	const trimmed = raw.trim();
	const isSelectorLike = /[.#[]/.test(trimmed) && SELECTOR_TAG_RE.test(trimmed);
	if (!isSelectorLike) {
		const cleaned = toCamelCase(trimmed.replace(/[^A-Za-z0-9]+/g, ' ').trim());
		return /^[A-Za-z_$]/.test(cleaned) ? cleaned : fallback;
	}
	const isInputTag = /^(?:textarea|input|select)(?=[.#[\s]|$)/i.test(trimmed);
	const stripped = trimmed.replace(SELECTOR_TAG_RE, ' ').replace(/[^A-Za-z0-9]+/g, ' ').trim();
	const parts = stripped.split(/\s+/).filter(Boolean);
	const deduped: string[] = [];
	for (const part of parts) {
		const lower = part.toLowerCase();
		if (UTILITY_TOKENS.has(lower)) continue;
		if (deduped.length && deduped[deduped.length - 1].toLowerCase() === lower) continue;
		deduped.push(part);
	}
	const stemParts =
		deduped.length >= 2 && deduped[0].toLowerCase() === 'feedback' && deduped[1].toLowerCase() === 'note'
			? deduped.slice(1)
			: deduped;
	const stem = toCamelCase(stemParts.join(' '));
	if (!stem || !/^[A-Za-z_$]/.test(stem)) return fallback;
	if (kind === 'action') {
		const pascal = toPascalCase(stemParts.join(' '));
		if (isInputTag) return `on${pascal}Change`;
		if (/^(?:on[A-Z]|submit|open|send|toggle|select|filter|confirm|review|retry|sign)/i.test(stem)) return stem;
		return `on${pascal}`;
	}
	return stem;
}

function uniqueProp(
	used: Set<string>,
	component: string,
	raw: string,
	kind: 'action' | 'field' | 'route'
) {
	const fallback = PROP_FALLBACK[kind];
	const rawBase = semanticPropBase(raw, kind);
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
	item: { kind?: 'action' | 'field' | 'route'; label: string; selector: string; component?: string },
	defaultComponent: string,
	candidates: string[],
	kind: 'page' | 'component'
): string {
	if (item.component && SVELTE_PATH_RE.test(item.component)) return item.component;
	if (item.component) return toSveltePath(item.component, 'component');
	if (kind === 'component' || item.kind === 'route' || !candidates.length) return defaultComponent;
	const itemTokens = new Set(tokens(item.label + ' ' + item.selector));
	let best = defaultComponent;
	let bestScore = 0;
	for (const comp of candidates) {
		const name =
			comp
				.split('/')
				.pop()
				?.replace(/\.svelte$/, '') ?? '';
		if (name.endsWith('Shell')) continue;
		const score = tokens(name).filter((t) => itemTokens.has(t)).length;
		if (score > bestScore) {
			bestScore = score;
			best = comp;
		}
	}
	return best;
}

const overlap = (list: string[], set: Set<string>) => list.filter((t) => set.has(t)).length;

function portTokensOf(port: string): string[] {
	const list = tokens(port);
	return list.length > 1 && list[0] === 'on' ? list.slice(1) : list;
}

function scoreCandidate(
	ownTokens: Set<string>,
	contextTokens: Set<string>,
	fac: DiscoveredFactory,
	step: { id: string; port: string; built?: boolean }
): number {
	const portNorm = portTokensOf(step.port);
	const portHits = overlap(portNorm, ownTokens);
	const stepHits = overlap(tokens(step.id), ownTokens);
	if (!portHits && !stepHits) return 0;
	let score =
		portHits * 4 +
		stepHits * 2 +
		overlap(tokens(fac.name.replace(/Factory$/, '')), contextTokens) * 2;
	if (portNorm.length && portHits === portNorm.length) score += 10;
	return score + (step.built || fac.source === 'design' ? 1 : 0);
}

function bestStepMatch(
	fac: DiscoveredFactory,
	own: Set<string>,
	ctx: Set<string>,
	meta: { kind: 'action' | 'field'; elementText: string; domainHits: number }
) {
	let best: { factory: string; step: string; port: string; score: number } | undefined;
	for (const step of fac.steps) {
		for (const portName of meta.kind === 'action' ? step.inputs : step.outputs) {
			const blocked =
				meta.kind === 'action' &&
				isDestructiveStepMatch(meta.elementText, `${step.id} ${portName}`);
			if (!isEligibleFactoryPort(portTokensOf(portName), own, meta.domainHits, blocked)) continue;
			const score = scoreCandidate(own, ctx, fac, {
				id: step.id,
				port: portName,
				built: step.built
			});
			if (score >= 4 && (!best || score > best.score))
				best = { factory: fac.name, step: step.id, port: portName, score };
		}
	}
	return best;
}

function matchFactory(
	factories: DiscoveredFactory[],
	own: Set<string>,
	ctx: Set<string>,
	meta: { kind: 'action' | 'field'; elementText: string; target: string }
) {
	let best: { factory: string; step: string; port: string; score: number } | undefined;
	for (const fac of factories) {
		if (isMetaFactory(fac.name, meta.target)) continue;
		const domainHits = overlap(tokens(fac.name.replace(/Factory$/, '')), ctx);
		const hit = bestStepMatch(fac, own, ctx, { ...meta, domainHits });
		if (hit && (!best || hit.score > best.score)) best = hit;
	}
	return best ? { factory: best.factory, step: best.step, port: best.port } : undefined;
}

function matchEndpoint(
	endpoints: DiscoveredEndpoint[],
	ownTokens: Set<string>,
	meta: { kind: 'action' | 'field'; prop: string; elementText: string; target: string }
) {
	const { kind, prop, elementText, target } = meta;
	let best: { endpoint: DiscoveredEndpoint; score: number } | undefined;
	for (const ep of endpoints) {
		if (/^\/api\/report/i.test(ep.path) && !/report/i.test(target)) continue;
		const epTokens = tokens(ep.path);
		const singular = epTokens.filter(
			(t) => t.endsWith('s') && ownTokens.has(t.slice(0, -1))
		).length;
		const score = overlap(epTokens, ownTokens) + singular;
		if (score > 0 && (!best || score > best.score)) best = { endpoint: ep, score };
	}
	if (!best) return undefined;
	const candidate = endpointToFactoryStep(best.endpoint, kind, prop);
	if (
		kind === 'action' &&
		isDestructiveStepMatch(elementText, `${candidate.step} ${candidate.port}`)
	)
		return undefined;
	return candidate;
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

const SHELL_TYPED_OWNERS: Record<string, { factory: string; step: string; port: string }> = {
	'field accountIdentityNameAvatar': {
		factory: 'ReadSession',
		step: 'read-session',
		port: 'request'
	},
	'field activeScopeWorkPersonal': {
		factory: 'ui-local',
		step: 'read-active-scope',
		port: 'scope'
	},
	'action workScope': {
		factory: 'SetScope',
		step: 'set-scope',
		port: 'scope'
	},
	'action personalScope': {
		factory: 'SetScope',
		step: 'set-scope',
		port: 'scope'
	}
};

function matchDeclaredProp(
	declared: Map<string, string> | null,
	used: Set<string>,
	component: string,
	raw: string,
	kind: 'action' | 'field'
): string | undefined {
	if (!declared) return undefined;
	const ok = (name: string, type: string) =>
		name !== 'children' &&
		name !== 'pathname' &&
		!used.has(component + ' ' + name) &&
		(kind === 'action' ? type.includes('=>') : !type.includes('=>'));
	const cleaned = toCamelCase(raw.replace(/[^A-Za-z0-9]+/g, ' ').trim());
	const direct = declared.get(cleaned);
	if (direct && ok(cleaned, direct)) return cleaned;
	const rawTokens = new Set(tokens(raw));
	let best: { name: string; score: number } | undefined;
	let tied = false;
	for (const [name, type] of declared) {
		if (!ok(name, type)) continue;
		const score = overlap(tokens(name), rawTokens);
		if (!score) continue;
		if (!best || score > best.score) {
			best = { name, score };
			tied = false;
		} else if (score === best.score) tied = true;
	}
	return best && !tied ? best.name : undefined;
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
	const candidates = kind === 'page' ? collectComponents(input) : [];
	const discovered = discoverCatalog(root, input);
	const typed = typedCatalogue(root);
	const usedProps = new Set<string>();
	const bindings = inventoryItems(planningInventory(input)).map((item) => {
		const rawComponent = assignComponent(item, defaultComp, candidates, kind);
		const component = rebindComponentPath(root, rawComponent, true) ?? rawComponent;
		const declared = item.kind === 'route' ? null : componentPropTypes(root, component);
		const matchedProp =
			item.kind === 'route'
				? undefined
				: matchDeclaredProp(declared, usedProps, component, item.label || item.selector, item.kind);
		const prop = matchedProp
			? (usedProps.add(component + ' ' + matchedProp), matchedProp)
			: uniqueProp(usedProps, component, item.label || item.selector, item.kind);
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
		const own = new Set(tokens(`${item.label} ${item.selector}`));
		const ctx = new Set([...own, ...tokens(`${compName} ${target}`)]);
		const shellTyped =
			typed && !('error' in typed) && compName === 'HubPagesShell'
				? SHELL_TYPED_OWNERS[`${item.kind} ${prop}`]
				: undefined;
		const factoryOwner =
			shellTyped ??
			matchFactory(discovered.factories, own, ctx, {
				kind: item.kind,
				elementText,
				target
			});
		let owner =
			factoryOwner ??
			(typed
				? undefined
				: matchEndpoint(discovered.endpoints, own, {
						kind: item.kind,
						prop,
						elementText,
						target
					})) ??
			(typed && /^(?:Hub|Project)/.test(target)
				? { factory: 'unresolved', step: 'unresolved', port: 'unresolved' }
				: fallbackOwner(target, item.kind, prop));
		let apiRequest: string;
		if ((typed && 'error' in typed) || owner.factory === 'unresolved') {
			owner = { factory: 'unresolved', step: 'unresolved', port: 'unresolved' };
			apiRequest = 'unresolved';
		} else if (
			/^(?:ReadPartsOverview|ReadPartsList|ReadPartDetail|ReadSession|ReadDevices|ReadComputers|ReadQuota|ReadOverviewStatus|SignOut)$/.test(
				owner.factory
			)
		) {
			apiRequest = resolveStepApiRequest(
				{ kind: item.kind, label: item.label, component, factory: owner.factory, step: owner.step },
				discovered
			);
		} else if (typed) {
			const hit = matchTypedEndpoint(typed.catalogue, item.kind, [owner.port, prop]);
			if (hit === 'ambiguous') {
				owner = { factory: 'unresolved', step: 'unresolved', port: 'unresolved' };
				apiRequest = 'unresolved';
			} else apiRequest = hit ? `${hit.method} ${hit.path}` : 'local only';
		} else {
			apiRequest = resolveStepApiRequest(
				{ kind: item.kind, label: item.label, component, factory: owner.factory, step: owner.step },
				discovered
			);
		}
		return { ...item, component, prop, ...owner, apiRequest };
	});
	return { bindings, states: isFeedbackWidgetTarget(target) ? feedbackWidgetStates() : proposeStates(target, kind) };
}
