// @harness-uid u_kw7hf3onif
import { lstatSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { projectHubRealTypes } from './factoryHubRealTypes';
import type { HubEndpointProjection, HubRealTypesProjection, HubTypeProjection } from './factoryHubRealTypes.types';

export type { HubEndpointProjection, HubRealTypesProjection, HubTypeProjection };
export interface TypedBindingLike {
	kind: 'action' | 'field' | 'route';
	prop: string;
	port: string;
	component: string;
	apiRequest?: string;
	factory?: string;
	step?: string;
	route?: string;
}
const catalogueCache = new Map<string, HubRealTypesProjection | string>();
export function hubCataloguePresent(root: string): boolean {
	return !!lstatSync(join(root, 'packages/hub/src/routes/api'), { throwIfNoEntry: false })?.isDirectory();
}
export function typedCatalogue(root: string): { catalogue: HubRealTypesProjection } | { error: string } | null {
	if (!hubCataloguePresent(root)) return null;
	const cached = catalogueCache.get(root);
	if (cached) return typeof cached === 'string' ? { error: cached } : { catalogue: cached };
	try {
		const catalogue = projectHubRealTypes(root);
		catalogueCache.set(root, catalogue);
		return { catalogue };
	} catch (cause) {
		const error = cause instanceof Error ? cause.message : String(cause);
		catalogueCache.set(root, error);
		return { error };
	}
}
const norm = (s: string) => s.replace(/[^A-Za-z0-9]/g, '').toLowerCase();
function fieldNames(type: HubTypeProjection | null): string[] {
	if (!type) return [];
	const own = type.fields.flatMap((f) => [f.name, ...(f.type ? fieldNames(f.type) : [])]);
	const variants = (type.variants ?? []).flatMap((v) => fieldNames(v));
	return [...new Set([...own, ...variants])];
}
function typeNames(type: HubTypeProjection | null): string[] {
	if (!type) return [];
	return [type.name, ...(type.variants ?? []).flatMap((v) => typeNames(v))];
}
function matchesName(candidates: string[], wanted: string[]): boolean {
	return wanted.some((w) => norm(w) && candidates.some((c) => norm(c) === norm(w)));
}
function verifiedResponseOutputs(ep: HubEndpointProjection): string[] {
	if (ep.method !== 'GET') return [];
	const { kind, name, variants } = ep.response;
	if (ep.path === '/api/projects' && kind === 'array' && name === 'ProjectSummary[]' && variants?.[0]?.name === 'ProjectSummary') return ['projects', 'request'];
	if (ep.path === '/api/projects/:projectId' && kind === 'interface' && name === 'ProjectSummary') return ['project'];
	if (ep.path === '/api/auth/status' && kind === 'interface' && name === 'AuthStatus') return ['session', 'request'];
	if (ep.path === '/api/account/devices' && kind === 'interface' && name === 'AccountDeviceInventory') return ['devices', 'request'];
	if (ep.path === '/api/remote/hosts' && kind === 'interface' && name === 'ReadComputersResult') return ['computers', 'request'];
	if (/^\/api\/projects\/:projectId\/parts\/(?:pages|components|factories)\/:partId$/.test(ep.path) && kind === 'interface') return ['part'];
	if (ep.path === '/api/projects/:projectId/parts/overview' && kind === 'interface') return ['overview'];
	if (/^\/api\/projects\/:projectId\/parts\/(?:pages|components|factories)$/.test(ep.path) && kind === 'array') return ['parts', 'pages', 'components', 'factories'];
	return [];
}
function matchesEndpointSide(ep: HubEndpointProjection, kind: 'action' | 'field', names: string[], type: HubTypeProjection | null): boolean {
	if (!type) return false;
	if (matchesName(names, fieldNames(type)) || matchesName(names, typeNames(type))) return true;
	return kind === 'field' && verifiedResponseOutputs(ep).includes(names[0] ?? '');
}
const isHubHomeSnapshot = (path: string) => path.trim().replace(/\/+$/, '') === '/api/hub-home';
export function matchTypedEndpoint(catalogue: HubRealTypesProjection, kind: 'action' | 'field', names: string[]): HubEndpointProjection | 'ambiguous' | null {
	const sideOf = (ep: HubEndpointProjection) => (kind === 'field' ? ep.response : ep.request);
	const hits = catalogue.endpoints.filter(
		(ep) => !isHubHomeSnapshot(ep.path) && (kind === 'field' ? ep.method === 'GET' : ep.method !== 'GET') && matchesEndpointSide(ep, kind, names, sideOf(ep))
	);
	if (hits.length <= 1) return hits[0] ?? null;
	const direct = hits.filter((ep) => {
		const side = sideOf(ep);
		return !!side && (matchesName(names, side.fields.map((f) => f.name)) || matchesName(names, [side.name]));
	});
	return direct.length === 1 ? direct[0] : 'ambiguous';
}
export function parseApiRequest(text: string): { method: string; path: string } | 'local' | null {
	if (text.trim() === 'local only') return 'local';
	const m = /^([A-Z]+)\s+(\/\S+)$/.exec(text.trim());
	return m ? { method: m[1], path: m[2] } : null;
}
function findEndpoint(catalogue: HubRealTypesProjection, method: string, path: string) {
	return catalogue.endpoints.find((e) => e.method === method && e.path === path);
}
function endpointSideIssue(ep: HubEndpointProjection, binding: TypedBindingLike, tag: string): string | null {
	const kind = binding.kind === 'field' ? 'field' : 'action';
	if (kind === 'action' && ep.method === 'POST' && ep.path === '/api/auth/logout') return null;
	const side = kind === 'field' ? ep.response : (ep.request ?? ep.query);
	if (!side) return `Endpoint ${ep.method} ${ep.path} has no proved request type for action ${tag}`;
	if (matchesEndpointSide(ep, kind, [binding.port, binding.prop], side)) return null;
	const label = kind === 'field' ? 'response' : 'request';
	return `Endpoint ${ep.method} ${ep.path} ${label} ${side.name} has no field compatible with ${tag} port "${binding.port}"`;
}
export function typedBindingIssue(catalogue: HubRealTypesProjection, binding: TypedBindingLike): string | null {
	const tag = `${binding.kind} ${binding.prop} (${binding.component})`;
	if (!binding.apiRequest?.trim())
		return binding.kind === 'route'
			? null
			: `Typed binding missing apiRequest for ${tag}; use a proved endpoint or "local only"`;
	const parsed = parseApiRequest(binding.apiRequest);
	if (parsed === 'local') {
		if (
			binding.kind === 'field' &&
			binding.factory &&
			binding.factory !== 'ui-local' &&
			binding.factory !== 'route' &&
			/^(?:Read|List)[A-Z]/.test(binding.factory)
		) {
			return `Read operation ${binding.factory}${binding.step ? '.' + binding.step : ''} for ${tag} cannot use "local only"; bind it to a proved GET endpoint in the Hub API catalogue`;
		}
		return null;
	}
	if (!parsed) return `Typed binding has unproved apiRequest "${binding.apiRequest}" for ${tag}`;
	if (isHubHomeSnapshot(parsed.path))
		return `Endpoint ${parsed.method} ${parsed.path} is the hub-home snapshot and is forbidden for ${tag}; bind to the operation's own small endpoint`;
	const ep = findEndpoint(catalogue, parsed.method, parsed.path);
	if (!ep)
		return `Typed binding endpoint ${parsed.method} ${parsed.path} is not in the Hub API catalogue for ${tag}`;
	return binding.kind === 'route' ? null : endpointSideIssue(ep, binding, tag);
}
function readLocal(root: string, rel: string): string | undefined {
	try {
		const info = lstatSync(join(root, rel));
		if (info.isSymbolicLink() || !info.isFile() || info.size > 2 * 1024 * 1024) return undefined;
		return readFileSync(join(root, rel), 'utf8');
	} catch {
		return undefined;
	}
}
function collectMembers(file: ts.SourceFile, members: readonly ts.TypeElement[]): Map<string, string> {
	const out = new Map<string, string>();
	for (const m of members)
		if (ts.isPropertySignature(m) && ts.isIdentifier(m.name) && m.type)
			out.set(m.name.text, m.type.getText(file).replace(/\s+/g, ' ').trim());
	return out;
}
function parsePropInterface(source: string, typeName: string): Map<string, string> | null {
	const file = ts.createSourceFile('props.ts', source, ts.ScriptTarget.Latest, true);
	for (const stmt of file.statements) {
		if (ts.isInterfaceDeclaration(stmt) && stmt.name.text === typeName)
			return collectMembers(file, stmt.members);
		if (ts.isTypeAliasDeclaration(stmt) && stmt.name.text === typeName && ts.isTypeLiteralNode(stmt.type))
			return collectMembers(file, stmt.type.members);
	}
	return null;
}
function parseInlineProps(source: string): Map<string, string> | null {
	for (const m of source.matchAll(/<script\b(?![^>]*\bmodule\b)[^>]*>([\s\S]*?)<\/script>/gi)) {
		const file = ts.createSourceFile('comp.ts', m[1], ts.ScriptTarget.Latest, true);
		for (const stmt of file.statements) {
			if (!ts.isVariableStatement(stmt)) continue;
			for (const d of stmt.declarationList.declarations) {
				if (d.initializer && ts.isCallExpression(d.initializer) && d.initializer.expression.getText(file) === '$props' && d.type && ts.isTypeLiteralNode(d.type))
					return collectMembers(file, d.type.members);
			}
		}
	}
	return null;
}
const propCache = new Map<string, Map<string, string> | null>();
export function componentPropTypes(root: string, component: string): Map<string, string> | null {
	const key = root + '\0' + component;
	if (propCache.has(key)) return propCache.get(key) ?? null;
	let result: Map<string, string> | null = null;
	const source = readLocal(root, component);
	const decl = source ? /:\s*([A-Za-z]\w*)\s*=\s*\$props\(\)/.exec(source) : null;
	if (source && !decl) result = parseInlineProps(source) ?? parsePropInterface(source, 'Props');
	else if (source && decl) {
		const sibling = readLocal(root, component.replace(/\.svelte$/, '.types.ts'));
		result = sibling ? parsePropInterface(sibling, decl[1]) : null;
	}
	propCache.set(key, result);
	return result;
}
function isStaticRoute(binding: TypedBindingLike): boolean {
	if (binding.kind !== 'route') return false;
	const href = binding.route ?? binding.step ?? '';
	return (!binding.factory || binding.factory === 'route') && !/:|\{/.test(href);
}
function isStringLiteralUnion(type: HubTypeProjection | undefined): boolean {
	return Boolean(
		type?.kind === 'union' &&
			type.variants?.length &&
			type.variants.every((v) => v.kind === 'literal' && /^["'].*["']$/.test(v.text))
	);
}
function responseFieldType(ep: HubEndpointProjection, wanted: string[]) {
	const field = ep.response.fields.find((f) => wanted.some((w) => norm(w) === norm(f.name)));
	const propName = wanted[1];
	const nested =
		propName && field && norm(field.name) !== norm(propName)
			? (field.type?.fields.find((f) => norm(f.name) === norm(propName)) ??
				field.type?.variants?.[0]?.fields.find((f) => norm(f.name) === norm(propName)))
			: undefined;
	const chosen = nested ?? field;
	const matched = matchesName(wanted, typeNames(ep.response)) || verifiedResponseOutputs(ep).includes(wanted[0] ?? '');
	return { typeName: chosen?.typeName ?? (matched ? ep.response.name : undefined), type: chosen?.type };
}
function typeMatchesProp(propType: string, typeName: string): boolean {
	const base = typeName.replace(/\[\]$/, '').trim();
	const tokens = propType.match(/[A-Za-z_]\w*/g) ?? [];
	return norm(propType) === norm(typeName) || tokens.some((t) => norm(t) === norm(base));
}
function fieldPropIssue(catalogue: HubRealTypesProjection, binding: TypedBindingLike, propType: string): string | null {
	const parsed = binding.apiRequest ? parseApiRequest(binding.apiRequest) : null;
	const ep = parsed && parsed !== 'local' ? findEndpoint(catalogue, parsed.method, parsed.path) : undefined;
	if (!ep) return null;
	if (
		binding.component.endsWith('/ExplorerCaptureGallery.svelte') &&
		binding.prop === 'items' &&
		binding.port === 'part' &&
		/^\/api\/projects\/:projectId\/parts\/(?:pages|components)\/:partId$/.test(ep.path)
	)
		return null;
	const { typeName, type } = responseFieldType(ep, [binding.port, binding.prop]);
	if (!typeName || (norm(propType) === 'string' && isStringLiteralUnion(type))) return null;
	return typeMatchesProp(propType, typeName)
		? null
		: `Field prop "${binding.prop}" type "${propType}" on ${binding.component} is incompatible with endpoint response field "${typeName}"`;
}
export function typedPropIssue(root: string, catalogue: HubRealTypesProjection, binding: TypedBindingLike): string | null {
	if (isStaticRoute(binding)) return null;
	const props = componentPropTypes(root, binding.component);
	if (!props) return null;
	const propType = props.get(binding.prop);
	if (propType === undefined)
		return `Prop "${binding.prop}" is not declared by existing component ${binding.component}`;
	if (binding.kind === 'action')
		return propType.includes('=>')
			? null
			: `Action prop "${binding.prop}" on ${binding.component} is not a function type: ${propType}`;
	return binding.kind === 'field' ? fieldPropIssue(catalogue, binding, propType) : null;
}
export function typedApiPromptText(root: string, cap = 12000): string {
	const typed = typedCatalogue(root);
	if (!typed) return '';
	if ('error' in typed)
		return [
			'Typed Hub API catalogue unresolved: ' + typed.error,
			'Do not bind any field or action to an endpoint. Mark endpoint-dependent bindings unresolved; never invent or hand-map an endpoint.'
		].join('\n');
	const rows: Array<Record<string, unknown>> = [];
	let size = 0;
	for (const ep of typed.catalogue.endpoints) {
		const row = {
			method: ep.method,
			path: ep.path,
			request: ep.request?.name ?? null,
			requestFields: fieldNames(ep.request),
			response: ep.response.name,
			responseFields: [...new Set([...verifiedResponseOutputs(ep), ...fieldNames(ep.response)])]
		};
		if (size + JSON.stringify(row).length > cap) break;
		size += JSON.stringify(row).length;
		rows.push(row);
	}
	return [
		'Typed Hub API catalogue (proved by client call sites; the only endpoints a field or action may bind):',
		JSON.stringify(rows),
		'Bind a field only when a listed response field (or the response type name) matches its port/prop. Bind an action only when a listed request field (or the request type name) matches its port/prop. Use apiRequest "METHOD path" exactly as listed, or "local only" when no listed endpoint matches. When more than one endpoint matches, mark the binding unresolved. Never invent a path, method or type.'
	].join('\n');
}
