// @harness-uid u_kw7hf3onif
import { existsSync, readFileSync } from 'node:fs';
import { dirname, isAbsolute, resolve } from 'node:path';
import { z } from 'zod';
import { canonicalSelectorId, isDestructiveStepMatch, isMetaFactory } from './uiWiringGuard';
import { resolveStepApiRequest } from './uiWiringApi';
import { discoverCatalog } from './uiWiringDiscovery';
import { proposeUiWiring } from './uiWiringPropose';
import { proposal, uiStates } from './uiWiringPlan';
import { stateKey, VIEWPORT_SIZES } from './uiWiringViews';

const record = z.record(z.string(), z.unknown());
const svelteRe = /^(?:packages\/[\w-]+\/)?src\/(?:[\w-]+\/)*[A-Za-z]\w*\.svelte$/;
const identRe = /^[A-Za-z_$][\w$]{0,79}$/;
const forbidden = new Set(['constructor', 'prototype', '__proto__']);

function str(v: unknown): string {
	return typeof v === 'string' ? v.trim() : '';
}

function readSafe(file: string): string | undefined {
	if (!existsSync(file)) return undefined;
	try {
		return readFileSync(file, 'utf8');
	} catch {
		return undefined;
	}
}

function parseSize(html: string, name: string): { width: number; height: number } {
	const m = /<meta[^>]+name=["']artboard-size["'][^>]+content=["'](\d+)x(\d+)["']/i.exec(html);
	if (m && Number(m[1]) > 0 && Number(m[2]) > 0) {
		return { width: Number(m[1]), height: Number(m[2]) };
	}
	const lower = name.toLowerCase();
	if (/phone|mobile/.test(lower)) return VIEWPORT_SIZES.phone;
	if (/tablet|ipad/.test(lower)) return VIEWPORT_SIZES.tablet;
	return VIEWPORT_SIZES.desktop;
}

function loadBoardHtml(root: string, baseDir: string, rel: string): string | undefined {
	const full = isAbsolute(rel) ? rel : resolve(root, rel);
	return readSafe(full) ?? readSafe(resolve(baseDir, rel));
}

function firstStr(entry: Record<string, unknown>, keys: string[]): string {
	for (const k of keys) {
		const val = str(entry[k]);
		if (val) return val;
	}
	return '';
}

function hydrateArtboard(root: string, baseDir: string, raw: unknown): unknown {
	const entry = record.safeParse(raw).data;
	if (!entry || firstStr(entry, ['html', 'content']).includes('<')) return raw;
	const rel = firstStr(entry, ['path', 'file']);
	const html = rel ? loadBoardHtml(root, baseDir, rel) : undefined;
	if (!html) return entry;
	const size = parseSize(html, firstStr(entry, ['name', 'title']) || rel);
	return { ...entry, html, width: entry.width ?? size.width, height: entry.height ?? size.height };
}

export function hydrateManifestObject(root: string, manifest: unknown, baseDir = root): unknown {
	const rec = record.safeParse(manifest).data;
	if (!rec || !Array.isArray(rec.artboards)) return manifest;
	return {
		...rec,
		artboards: rec.artboards.map((a) => hydrateArtboard(root, baseDir, a))
	};
}

export function wrapManifestDeps(
	root: string,
	deps: unknown,
	observe: (value: unknown) => void
): unknown {
	const host = record.safeParse(deps).data;
	const readerKey = 'filesystem.read-design-manifest';
	if (!host || typeof host[readerKey] !== 'function') return deps;
	const orig = host[readerKey] as typeof wrapped;
	const wrapped = async (
		action: string,
		req: Record<string, unknown>
	): Promise<Record<string, unknown>> => {
		const res = await orig(action, req);
		const reqPath = str(req?.path);
		const baseDir = reqPath ? dirname(resolve(root, reqPath)) : root;
		if (typeof res?.content === 'string') {
			try {
				const hydrated = hydrateManifestObject(root, JSON.parse(res.content), baseDir);
				observe(hydrated);
				return { ...res, content: JSON.stringify(hydrated) };
			} catch {
				return res;
			}
		}
		observe(res.manifest ?? res);
		if ('manifest' in res) {
			return { ...res, manifest: hydrateManifestObject(root, res.manifest, baseDir) };
		}
		return hydrateManifestObject(root, res, baseDir) as Record<string, unknown>;
	};
	return { ...host, [readerKey]: Object.assign(wrapped, orig) };
}

function clip(v: unknown, max = 240): string {
	return str(v).slice(0, max).trim();
}

function isAllowedKind(kind: unknown): kind is 'action' | 'field' | 'route' {
	return kind === 'action' || kind === 'field' || kind === 'route';
}

function isSafeBindingTarget(
	kind: 'action' | 'field' | 'route',
	parts: Record<'selector' | 'label' | 'prop' | 'factory' | 'step' | 'port', string>,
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
	const prop = /^unresolved$/i.test(str(b.prop)) && b.kind === 'field' ? port : str(b.prop);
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
	return states;
}

function elementKey(b: { kind: string; selector: string }): string {
	const id = canonicalSelectorId(b.selector);
	const group = b.kind === 'field' ? 'field' : 'interactive';
	return id ? `${group} ${id}` : `${b.kind} ${b.selector}`;
}

export function mergeInferredProposal(root: string, input: Record<string, unknown>, raw: unknown) {
	const fallback = proposeUiWiring(root, input);
	const rec = record.safeParse(raw).data;
	if (!rec) return fallback;
	const target =
		str(input['validated target name']) || str(input['target name']) || str(input.name);
	const fallbackRoutes = fallback.bindings.filter((b) => b.kind === 'route' || 'ownership' in b);
	const fallbackOther = fallback.bindings.filter((b) => b.kind !== 'route' && !('ownership' in b));
	const catalog = discoverCatalog(root, input);
	const rawBindings =
		!fallback.bindings.some((b) => b.step === 'route-param') && Array.isArray(rec.bindings)
			? rec.bindings
					.map((b) => normalizeBinding(b, target))
					.filter((b) => b !== undefined)
					.map((b) => ({
						...b,
						...(input.kind === 'component' &&
						b.component.endsWith('/' + target + '.svelte') &&
						fallback.bindings.length
							? { component: fallback.bindings[0].component }
							: {}),
						apiRequest: b.apiRequest ?? resolveStepApiRequest(b, catalog)
					}))
			: [];
	const usedKeys = new Set<string>();
	const usedProps = new Set<string>();
	const bindings = [];
	for (const b of [...fallbackRoutes, ...rawBindings, ...fallbackOther]) {
		const elKey = elementKey(b);
		const propKey = `${b.component} ${b.prop}`;
		if (usedKeys.has(elKey) || usedProps.has(propKey)) continue;
		usedKeys.add(elKey);
		usedProps.add(propKey);
		bindings.push(b);
	}
	const candidate = { bindings, states: mergeStates(rec.states, fallback.states) };
	return proposal.safeParse(candidate).success ? candidate : fallback;
}
