// @harness-uid u_kw7hf3onif
import { existsSync, readFileSync } from 'node:fs';
import { dirname, isAbsolute, resolve } from 'node:path';
import { z } from 'zod';
import { canonicalSelectorId, isDestructiveStepMatch, isMetaFactory } from './uiWiringGuard';
import { resolveStepApiRequest } from './uiWiringApi';
import { discoverCatalog } from './uiWiringDiscovery';
import { normalizePlainRoute, previewRoutes, rebindComponentPath } from './uiWiringInventory';
import { proposeUiWiring } from './uiWiringPropose';
import { proposal, uiStates } from './uiWiringPlan';
import { normalizeRepeatedSelector } from './uiWiringRepeated';
import { VIEWPORT_SIZES } from './uiWiringViews';

const record = z.record(z.string(), z.unknown());
const svelteRe = /^(?:packages\/[\w-]+\/)?src\/(?:[\w-]+\/)*[A-Za-z]\w*\.svelte$/;
const identRe = /^[A-Za-z_$][\w$]{0,79}$/;
const forbidden = new Set(['constructor', 'prototype', '__proto__']);

function str(v: unknown): string {
	return typeof v === 'string' ? v.trim() : '';
}

function readSafe(file: string): string | undefined {
	if (!existsSync(file)) return undefined;
	try { return readFileSync(file, 'utf8'); } catch { return undefined; }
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
	return { ...rec, artboards: rec.artboards.map((a) => hydrateArtboard(root, baseDir, a)) };
}

export function wrapManifestDeps(root: string, deps: unknown): unknown {
	const host = record.safeParse(deps).data;
	const readerKey = 'filesystem.read-design-manifest';
	if (!host || typeof host[readerKey] !== 'function') return deps;
	const orig = host[readerKey] as (action: string, req: Record<string, unknown>) => Promise<Record<string, unknown>>;
	const wrapped = async (action: string, req: Record<string, unknown>) => {
		const res = await orig(action, req);
		const reqPath = str(req?.path);
		const baseDir = reqPath ? dirname(resolve(root, reqPath)) : root;
		if (typeof res?.content === 'string') {
			try { return { ...res, content: JSON.stringify(hydrateManifestObject(root, JSON.parse(res.content), baseDir)) }; }
			catch { return res; }
		}
		if (res && typeof res === 'object' && 'manifest' in res)
			return { ...res, manifest: hydrateManifestObject(root, res.manifest, baseDir) };
		return hydrateManifestObject(root, res, baseDir) as Record<string, unknown>;
	};
	return { ...host, [readerKey]: Object.assign(wrapped, orig) };
}

function clip(v: unknown, max = 240): string { return str(v).slice(0, max).trim(); }
function isAllowedKind(kind: unknown): kind is 'action' | 'field' | 'route' {
	return kind === 'action' || kind === 'field' || kind === 'route';
}
function isSafeBindingTarget(
	kind: 'action' | 'field' | 'route',
	parts: { selector: string; label: string; prop: string; factory: string; step: string; port: string },
	target: string
): boolean {
	if (kind !== 'route' && isMetaFactory(parts.factory, target)) return false;
	return !(kind === 'action' && isDestructiveStepMatch(`${parts.label} ${parts.selector} ${parts.prop}`, `${parts.step} ${parts.port}`));
}
function optionalMeta(b: Record<string, unknown>) {
	const route = clip(b.route), apiRequest = clip(b.apiRequest);
	return { ...(route ? { route } : {}), ...(apiRequest ? { apiRequest } : {}) };
}

function normalizeBinding(raw: unknown, target: string, root: string, mounted: Set<string> | undefined) {
	const b = record.safeParse(raw).data;
	if (!b || !isAllowedKind(b.kind)) return undefined;
	const vals = ['selector', 'label', 'factory', 'step', 'port'].map((k) => clip(b[k]));
	if (vals.some((v) => !v || v.toLowerCase() === 'unresolved')) return undefined;
	const [selector, label, factory, step, port] = vals;
	const rawComponent = str(b.component);
	const prop = str(b.prop);
	if (!svelteRe.test(rawComponent) || !identRe.test(prop) || forbidden.has(prop)) return undefined;
	const component = rebindComponentPath(root, rawComponent, false);
	if (!component || !isSafeBindingTarget(b.kind, { selector, label, prop, factory, step, port }, target))
		return undefined;
	if (b.kind === 'route') {
		const route = normalizePlainRoute(clip(b.route) || step);
		if (!route || (mounted && !mounted.has(route))) return undefined;
		const apiRequest = clip(b.apiRequest);
		return {
			kind: 'route' as const, selector, label, component, prop, factory: 'route', step: route, port: 'navigate', route,
			...(apiRequest ? { apiRequest } : {})
		};
	}
	return { kind: b.kind, selector, label, component, prop, factory, step, port, ...optionalMeta(b) };
}

function normalizeState(raw: unknown): { name: string; when: string; shows: string } | { name: string; notApplicable: string } | undefined {
	const s = record.safeParse(raw).data;
	const name = s ? clip(s.name) : '';
	if (!s || !name) return undefined;
	const when = clip(s.when), shows = clip(s.shows);
	if (when && shows) return { name, when, shows };
	const notApplicable = clip(s.notApplicable);
	return notApplicable ? { name, notApplicable } : undefined;
}
function stateKey(name: string): string { return name.toLowerCase().replace(/[^a-z0-9]+/g, ''); }

function mergeStates(raw: unknown, fallback: ReturnType<typeof proposeUiWiring>['states']) {
	const rawStates = Array.isArray(raw) ? raw.map(normalizeState).filter((s) => s !== undefined) : [];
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

function elementKey(b: { kind: string; selector: string }): string {
	const normalized = normalizeRepeatedSelector(b.selector);
	const id = canonicalSelectorId(normalized);
	const group = b.kind === 'field' ? 'field' : 'interactive';
	return id ? `${group} ${id}` : `${b.kind} ${normalized}`;
}

function rebindFallback<T extends { kind: string; component: string; step: string; route?: string }>(
	root: string,
	b: T
): T | undefined {
	const component = rebindComponentPath(root, b.component, true);
	if (!component) return undefined;
	if (b.kind !== 'route') return { ...b, component };
	const route = normalizePlainRoute(b.route ?? b.step) ?? b.step;
	return { ...b, component, step: route, route };
}

export function mergeInferredProposal(root: string, input: Record<string, unknown>, raw: unknown) {
	const fallback = proposeUiWiring(root, input);
	const fallbackBindings = fallback.bindings.map((b) => rebindFallback(root, b)).filter((b) => b !== undefined);
	const rec = record.safeParse(raw).data;
	if (!rec) return { ...fallback, bindings: fallbackBindings };
	const target = str(input['validated target name']) || str(input['target name']) || str(input.name);
	const fallbackRoutes = fallbackBindings.filter((b) => b.kind === 'route');
	const fallbackOther = fallbackBindings.filter((b) => b.kind !== 'route');
	const containers = fallbackOther.filter((b) => b.kind === 'field' && !normalizeRepeatedSelector(b.selector).includes(':nth')).map((b) => b.selector);
	const catalog = discoverCatalog(root, input), mounted = previewRoutes(root);
	const rawBindings = Array.isArray(rec.bindings)
		? rec.bindings
				.map((b) => normalizeBinding(b, target, root, mounted))
				.filter((b): b is NonNullable<typeof b> => Boolean(b) && (b!.kind !== 'field' || !containers.some((c) => {
					const norm = normalizeRepeatedSelector(b!.selector);
					return norm.startsWith(c + ' ') || norm.startsWith(c + '>');
				})))
				.map((b) => ({ ...b, apiRequest: b.apiRequest ?? resolveStepApiRequest(b, catalog) }))
		: [];
	const usedKeys = new Set<string>(), usedProps = new Set<string>(), bindings = [];
	for (const b of [...fallbackRoutes, ...rawBindings, ...fallbackOther]) {
		const elKey = elementKey(b), propKey = `${b.component} ${b.prop}`;
		if (usedKeys.has(elKey) || usedProps.has(propKey)) continue;
		usedKeys.add(elKey);
		usedProps.add(propKey);
		bindings.push(b);
	}
	const candidate = { bindings, states: mergeStates(rec.states, fallback.states) };
	return proposal.safeParse(candidate).success ? candidate : { ...fallback, bindings: fallbackBindings };
}
