// @harness-uid u_kw7hf3onif
import { lstatSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { projectHubRealTypes } from './factoryHubRealTypes';
import type {
	HubEndpointProjection,
	HubRealTypesProjection,
	HubTypeProjection
} from './factoryHubRealTypes.types';

export type { HubEndpointProjection, HubRealTypesProjection, HubTypeProjection };
export interface TypedBindingLike {
	kind: 'action' | 'field' | 'route';
	prop: string;
	port: string;
	component: string;
	apiRequest?: string;
}
const catalogueCache = new Map<string, HubRealTypesProjection | string>();
export function hubCataloguePresent(root: string): boolean {
	return !!lstatSync(join(root, 'packages/hub/src/routes/api'), {
		throwIfNoEntry: false
	})?.isDirectory();
}
export function typedCatalogue(
	root: string
): { catalogue: HubRealTypesProjection } | { error: string } | null {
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
export function matchTypedEndpoint(
	catalogue: HubRealTypesProjection,
	kind: 'action' | 'field',
	names: string[]
): HubEndpointProjection | 'ambiguous' | null {
	const hits = catalogue.endpoints.filter((ep) => {
		const side = kind === 'field' ? ep.response : ep.request;
		return !!side && (matchesName(names, fieldNames(side)) || matchesName(names, typeNames(side)));
	});
	return hits.length > 1 ? 'ambiguous' : (hits[0] ?? null);
}
export function parseApiRequest(text: string): { method: string; path: string } | 'local' | null {
	if (text.trim() === 'local only') return 'local';
	const m = /^([A-Z]+)\s+(\/\S+)$/.exec(text.trim());
	return m ? { method: m[1], path: m[2] } : null;
}
function findEndpoint(catalogue: HubRealTypesProjection, method: string, path: string) {
	return catalogue.endpoints.find((e) => e.method === method && e.path === path);
}
export function typedBindingIssue(
	catalogue: HubRealTypesProjection,
	binding: TypedBindingLike
): string | null {
	const tag = `${binding.kind} ${binding.prop} (${binding.component})`;
	if (!binding.apiRequest?.trim()) {
		if (binding.kind === 'route') return null;
		return `Typed binding missing apiRequest for ${tag}; use a proved endpoint or "local only"`;
	}
	const parsed = parseApiRequest(binding.apiRequest);
	if (parsed === 'local') return null;
	if (!parsed) return `Typed binding has unproved apiRequest "${binding.apiRequest}" for ${tag}`;
	const ep = findEndpoint(catalogue, parsed.method, parsed.path);
	if (!ep)
		return `Typed binding endpoint ${parsed.method} ${parsed.path} is not in the Hub API catalogue for ${tag}`;
	if (binding.kind === 'route') return null;
	const names = [binding.port, binding.prop];
	if (binding.kind === 'field')
		return matchesName(names, fieldNames(ep.response)) || matchesName(names, typeNames(ep.response))
			? null
			: `Endpoint ${parsed.method} ${parsed.path} response ${ep.response.name} has no field compatible with ${tag} port "${binding.port}"`;
	if (!ep.request)
		return `Endpoint ${parsed.method} ${parsed.path} has no proved request type for action ${tag}`;
	return matchesName(names, fieldNames(ep.request)) || matchesName(names, typeNames(ep.request))
		? null
		: `Endpoint ${parsed.method} ${parsed.path} request ${ep.request.name} has no field compatible with ${tag} port "${binding.port}"`;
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
function parsePropInterface(source: string, typeName: string): Map<string, string> | null {
	const file = ts.createSourceFile('props.ts', source, ts.ScriptTarget.Latest, true);
	const collect = (members: readonly ts.TypeElement[]) => {
		const out = new Map<string, string>();
		for (const m of members)
			if (ts.isPropertySignature(m) && ts.isIdentifier(m.name) && m.type)
				out.set(m.name.text, m.type.getText(file).replace(/\s+/g, ' ').trim());
		return out;
	};
	for (const stmt of file.statements) {
		if (ts.isInterfaceDeclaration(stmt) && stmt.name.text === typeName)
			return collect(stmt.members);
		if (
			ts.isTypeAliasDeclaration(stmt) &&
			stmt.name.text === typeName &&
			ts.isTypeLiteralNode(stmt.type)
		)
			return collect(stmt.type.members);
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
	if (source && !decl) result = parsePropInterface(source, 'Props');
	else if (source && decl) {
		const sibling = readLocal(root, component.replace(/\.svelte$/, '.types.ts'));
		result = sibling ? parsePropInterface(sibling, decl[1]) : null;
	}
	propCache.set(key, result);
	return result;
}
export function typedPropIssue(
	root: string,
	catalogue: HubRealTypesProjection,
	binding: TypedBindingLike
): string | null {
	const props = componentPropTypes(root, binding.component);
	if (!props) return null;
	const propType = props.get(binding.prop);
	if (propType === undefined)
		return `Prop "${binding.prop}" is not declared by existing component ${binding.component}`;
	if (binding.kind === 'action')
		return propType.includes('=>')
			? null
			: `Action prop "${binding.prop}" on ${binding.component} is not a function type: ${propType}`;
	if (binding.kind !== 'field' || !binding.apiRequest) return null;
	const parsed = parseApiRequest(binding.apiRequest);
	const ep =
		parsed && parsed !== 'local' ? findEndpoint(catalogue, parsed.method, parsed.path) : undefined;
	if (!ep) return null;
	const wanted = [binding.port, binding.prop];
	const field = ep.response.fields.find((f) => wanted.some((w) => norm(w) === norm(f.name)));
	const fieldType =
		field?.typeName ?? (matchesName(wanted, typeNames(ep.response)) ? ep.response.name : undefined);
	if (!fieldType) return null;
	return norm(propType).includes(norm(fieldType))
		? null
		: `Field prop "${binding.prop}" type "${propType}" on ${binding.component} is incompatible with endpoint response field "${fieldType}"`;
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
			responseFields: fieldNames(ep.response)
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
