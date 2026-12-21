// @harness-uid u_kw7hf3onif
import { z } from 'zod';
import { isDestructiveStepMatch, isMetaFactory } from './uiWiringGuard';
import { resolveStepApiRequest } from './uiWiringApi';
import { discoverCatalog } from './uiWiringDiscovery';
import { mergeBindings, proposeUiWiring } from './uiWiringPropose';
import { proposal, uiStates } from './uiWiringPlan';
import { hydrateManifestObject, str, wrapManifestDeps } from './uiWiringManifestHydrate';

export { hydrateManifestObject, wrapManifestDeps };

const record = z.record(z.string(), z.unknown());
const svelteRe = /^(?:packages\/[\w-]+\/)?src\/(?:[\w-]+\/)*[A-Za-z]\w*\.svelte$/;
const identRe = /^[A-Za-z_$][\w$]{0,79}$/;
const forbidden = new Set(['constructor', 'prototype', '__proto__']);

function clip(v: unknown, max = 240): string {
	return str(v).slice(0, max).trim();
}

function isAllowedKind(kind: unknown): kind is 'action' | 'field' | 'route' {
	return kind === 'action' || kind === 'field' || kind === 'route';
}

function isSafeBindingTarget(
	kind: 'action' | 'field' | 'route',
	parts: {
		selector: string;
		label: string;
		prop: string;
		factory: string;
		step: string;
		port: string;
	},
	target: string
): boolean {
	if (kind !== 'route' && isMetaFactory(parts.factory, target)) return false;
	if (
		kind === 'action' &&
		isDestructiveStepMatch(
			`${parts.label} ${parts.selector} ${parts.prop}`,
			`${parts.step} ${parts.port}`
		)
	)
		return false;
	return true;
}

function optionalMeta(b: Record<string, unknown>) {
	const route = clip(b.route);
	const apiRequest = clip(b.apiRequest);
	return { ...(route ? { route } : {}), ...(apiRequest ? { apiRequest } : {}) };
}

function normalizeBinding(raw: unknown, target: string) {
	const b = record.safeParse(raw).data;
	if (!b || !isAllowedKind(b.kind)) return undefined;
	const vals = ['selector', 'label', 'factory', 'step', 'port'].map((k) => clip(b[k]));
	if (vals.some((v) => !v || v.toLowerCase() === 'unresolved')) return undefined;
	const [selector, label, factory, step, port] = vals;
	const component = str(b.component);
	const prop = str(b.prop);
	if (!svelteRe.test(component) || !identRe.test(prop) || forbidden.has(prop)) return undefined;
	if (!isSafeBindingTarget(b.kind, { selector, label, prop, factory, step, port }, target))
		return undefined;
	return {
		kind: b.kind,
		selector,
		label,
		component,
		prop,
		factory,
		step,
		port,
		...optionalMeta(b)
	};
}

function normalizeState(
	raw: unknown
):
	| { name: string; when: string; shows: string }
	| { name: string; notApplicable: string }
	| undefined {
	const s = record.safeParse(raw).data;
	const name = s ? clip(s.name) : '';
	if (!s || !name) return undefined;
	const when = clip(s.when);
	const shows = clip(s.shows);
	if (when && shows) return { name, when, shows };
	const notApplicable = clip(s.notApplicable);
	return notApplicable ? { name, notApplicable } : undefined;
}

function stateKey(name: string): string {
	return name.toLowerCase().replace(/[^a-z0-9]+/g, '');
}

function mergeStates(raw: unknown, fallback: ReturnType<typeof proposeUiWiring>['states']) {
	const rawStates = Array.isArray(raw)
		? raw.map(normalizeState).filter((s) => s !== undefined)
		: [];
	const seen = new Set<string>();
	const states = [];
	for (const s of [...rawStates, ...fallback]) {
		const key = stateKey(s.name);
		if (seen.has(key)) continue;
		seen.add(key);
		const canon = uiStates.find((u) => stateKey(u) === key);
		states.push(canon ? { ...s, name: canon } : s);
	}
	for (const name of uiStates) {
		const fb = !seen.has(stateKey(name)) ? fallback.find((s) => s.name === name) : undefined;
		if (fb) states.push(fb);
	}
	return states;
}

export function mergeInferredProposal(root: string, input: Record<string, unknown>, raw: unknown) {
	const fallback = proposeUiWiring(root, input);
	const rec = record.safeParse(raw).data;
	if (!rec) return fallback;
	const target =
		str(input['validated target name']) || str(input['target name']) || str(input.name);
	const catalog = discoverCatalog(root, input);
	const rawBindings = Array.isArray(rec.bindings)
		? rec.bindings
				.map((b) => normalizeBinding(b, target))
				.filter((b) => b !== undefined)
				.map((b) => ({
					...b,
					apiRequest: b.apiRequest ?? resolveStepApiRequest(b, catalog)
				}))
		: [];
	const bindings = mergeBindings(fallback.bindings, rawBindings, input);
	const candidate = { bindings, states: mergeStates(rec.states, fallback.states) };
	return proposal.safeParse(candidate).success ? candidate : fallback;
}
