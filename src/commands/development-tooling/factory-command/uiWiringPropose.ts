// @harness-uid u_kw7hf3onif
import { z } from 'zod';
import { toCamelCase, toKebabCase, toPascalCase } from '../../../core/case';
import {
	discoverCatalog,
	endpointToFactoryStep,
	type DiscoveredEndpoint,
	type DiscoveredFactory
} from './uiWiringDiscovery';
import { inventoryItems, planningInventory } from './uiWiringInventory';
import { uiStates } from './uiWiringPlan';
import { deriveResponsibilities } from './uiWiringResponsibilities';

const record = z.record(z.string(), z.unknown());
const sveltePath = /^(?:packages\/[\w-]+\/)?src\/(?:[\w-]+\/)*[A-Za-z]\w*\.svelte$/;
const forbiddenProps = new Set(['constructor', 'prototype', '__proto__']);
const maxPropLength = 72;

function tokens(text: string): string[] {
	return text.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase().split(/[^a-z0-9]+/).filter((t) => t.length > 1);
}

function uniqueProp(used: Set<string>, component: string, raw: string, kind: 'action' | 'field') {
	const fallback = kind === 'action' ? 'onAction' : 'value';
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

function toSveltePath(name: string, kind: 'page' | 'component'): string {
	if (sveltePath.test(name)) return name;
	const clean = toPascalCase(name.replace(/\.svelte$/i, '').replace(/[^A-Za-z0-9]+/g, ' ').trim());
	const file = clean || (kind === 'component' ? 'TargetComponent' : 'TargetPage');
	return kind === 'component' ? `src/components/${file}.svelte` : `src/pages/${file}.svelte`;
}

function extractEntryPath(item: unknown): string | undefined {
	if (typeof item === 'string' && item.trim()) return toSveltePath(item.trim(), 'component');
	const rec = record.safeParse(item).data;
	if (!rec) return undefined;
	if (typeof rec.path === 'string' && sveltePath.test(rec.path)) return rec.path;
	const label = ((typeof rec.name === 'string' ? rec.name : '') || (typeof rec.title === 'string' ? rec.title : '')).trim();
	return label ? toSveltePath(label, 'component') : undefined;
}

function collectComponents(input: Record<string, unknown>) {
	const found = new Set<string>();
	const reused = new Set<string>();
	for (const key of ['plan-shared output', 'plan-sections output', 'shared library index', 'repo modules index']) {
		const raw = input[key];
		const list = Array.isArray(raw) ? raw : (record.safeParse(raw).data?.components as unknown[]);
		if (!Array.isArray(list)) continue;
		const isExisting = key === 'shared library index' || key === 'repo modules index';
		for (const item of list) {
			const path = extractEntryPath(item);
			if (!path) continue;
			found.add(path);
			if (isExisting) reused.add(path);
		}
	}
	return { candidates: [...found], reused };
}

function assignComponent(
	item: { label: string; selector: string; component?: string },
	defaultComponent: string,
	candidates: string[],
	kind: 'page' | 'component'
): string {
	if (item.component && sveltePath.test(item.component)) return item.component;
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

const overlap = (list: string[], set: Set<string>) => list.filter((t) => set.has(t)).length;

function scoreCandidate(
	ownTokens: Set<string>,
	contextTokens: Set<string>,
	fac: DiscoveredFactory,
	step: { id: string; port: string; built?: boolean }
): number {
	const portNorm = tokens(step.port);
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

function matchFactory(
	factories: DiscoveredFactory[],
	ownTokens: Set<string>,
	contextTokens: Set<string>,
	kind: 'action' | 'field'
) {
	let best: { factory: string; step: string; port: string; score: number } | undefined;
	for (const fac of factories) {
		for (const step of fac.steps) {
			const ports = kind === 'action' ? step.inputs : step.outputs;
			for (const portName of ports) {
				const score = scoreCandidate(ownTokens, contextTokens, fac, {
					id: step.id,
					port: portName,
					built: step.built
				});
				if (score >= 4 && (!best || score > best.score))
					best = { factory: fac.name, step: step.id, port: portName, score };
			}
		}
	}
	return best ? { factory: best.factory, step: best.step, port: best.port } : undefined;
}

function matchEndpoint(
	endpoints: DiscoveredEndpoint[],
	ownTokens: Set<string>,
	kind: 'action' | 'field',
	prop: string
) {
	let best: { endpoint: DiscoveredEndpoint; score: number } | undefined;
	for (const ep of endpoints) {
		const epTokens = tokens(ep.path);
		const singular = epTokens.filter(
			(t) => t.endsWith('s') && ownTokens.has(t.slice(0, -1))
		).length;
		const score = overlap(epTokens, ownTokens) + singular;
		if (score > 0 && (!best || score > best.score)) best = { endpoint: ep, score };
	}
	return best ? endpointToFactoryStep(best.endpoint, kind, prop) : undefined;
}

function fallbackOwner(opts: {
	target: string;
	kind: 'action' | 'field';
	prop: string;
	pageMode: boolean;
	compName: string;
}) {
	const rawDomain = (opts.compName || opts.target).replace(/(?:Page|Component)$/, '');
	const domain = toPascalCase(rawDomain.replace(/[^A-Za-z0-9]+/g, ' ').trim()) || 'App';
	if (!opts.pageMode) {
		const factory = domain.endsWith('Factory') ? domain : domain + 'Factory';
		return { factory, step: `${opts.kind === 'action' ? 'handle' : 'load'}-${toKebabCase(opts.prop) || 'state'}`, port: opts.prop };
	}
	const base = domain.replace(/Factory$/, '');
	if (opts.kind === 'field') return { factory: `${base}ReadFactory`, step: `read-${toKebabCase(base) || 'data'}`, port: opts.prop };
	return { factory: `${base}ActionsFactory`, step: toKebabCase(opts.prop) || 'handle-action', port: opts.prop };
}

const stateTemplates: Record<string, [string, string]> = {
	loading: ['Initial data for %s is loading', 'Loading placeholder and disabled actions'],
	empty: ['No records are available for %s', 'Empty state message with primary action'],
	error: ['A factory step fails for %s', 'Inline error notice with retry option'],
	populated: ['Factory outputs are ready for %s', 'Rendered data fields and active controls'],
	disabled: ['Controls are unavailable in %s', 'Disabled interactive controls'],
	offline: ['Device or host is offline for %s', 'Offline banner and disabled mutations'],
	'pending approval': [
		'An action in %s awaits approval',
		'Pending approval badge preventing duplicate submits'
	]
};

function proposeStates(target: string, kind: 'page' | 'component') {
	const subject = `${target || 'UI'} ${kind}`;
	return uiStates.map((name) => {
		const [when, shows] = stateTemplates[name];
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
	const { candidates, reused } = kind === 'page' ? collectComponents(input) : { candidates: [], reused: new Set<string>() };
	const discovered = discoverCatalog(root, input);
	const usedProps = new Set<string>();
	const items = inventoryItems(planningInventory(input));
	const bindings = items.map((item) => {
		const component = assignComponent(item, defaultComp, candidates, kind);
		const prop = uniqueProp(usedProps, component, item.label || item.selector, item.kind);
		const compName = component.split('/').at(-1)?.replace(/\.svelte$/, '') ?? '';
		const own = new Set(tokens(`${item.label} ${item.selector} ${prop}`));
		const ctx = new Set([...own, ...tokens(`${compName} ${target}`)]);
		const owner =
			matchFactory(discovered.factories, own, ctx, item.kind) ??
			matchEndpoint(discovered.endpoints, own, item.kind, prop) ??
			fallbackOwner({ target, kind: item.kind, prop, pageMode: kind === 'page', compName });
		return { ...item, component, prop, ...owner };
	});
	const states = proposeStates(target, kind);
	const responsibilities = deriveResponsibilities({
		target,
		kind,
		items,
		bindings: bindings.map((b) => ({ ...b, moduleSha256: null, definitionSha256: null })),
		states,
		reusedPaths: reused,
		pageComponent: kind === 'page' ? defaultComp : undefined,
		discoveredFactories: new Set(discovered.factories.map((f) => f.name))
	});
	return { bindings, states, responsibilities };
}
