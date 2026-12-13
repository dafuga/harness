// @harness-uid u_kw7hf3onif
import { lstatSync } from 'node:fs';
import { join } from 'node:path';
import { projectHubRealTypes } from './factoryHubRealTypes';
import type {
	HubEndpointProjection,
	HubRealTypesProjection,
	HubTypeProjection
} from './factoryHubRealTypes.types';
import { componentPropTypes } from './uiWiringPropTypes';

export type { HubEndpointProjection, HubRealTypesProjection, HubTypeProjection };
export { componentPropTypes };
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
function bindingTag(binding: TypedBindingLike): string {
	return `${binding.kind} ${binding.prop} (${binding.component})`;
}
function missingApiRequestIssue(binding: TypedBindingLike, tag: string): string | null {
	if (binding.apiRequest?.trim()) return null;
	if (binding.kind === 'route') return null;
	return `Typed binding missing apiRequest for ${tag}; use a proved endpoint or "local only"`;
}
function sideMatches(names: string[], side: HubTypeProjection): boolean {
	return matchesName(names, fieldNames(side)) || matchesName(names, typeNames(side));
}
function fieldSideIssue(
	ep: HubEndpointProjection,
	binding: TypedBindingLike,
	tag: string,
	parsed: { method: string; path: string }
): string | null {
	const names = [binding.port, binding.prop];
	return sideMatches(names, ep.response)
		? null
		: `Endpoint ${parsed.method} ${parsed.path} response ${ep.response.name} has no field compatible with ${tag} port "${binding.port}"`;
}
function requestSideIssue(
	ep: HubEndpointProjection,
	binding: TypedBindingLike,
	tag: string,
	parsed: { method: string; path: string }
): string | null {
	if (!ep.request)
		return `Endpoint ${parsed.method} ${parsed.path} has no proved request type for action ${tag}`;
	const names = [binding.port, binding.prop];
	return sideMatches(names, ep.request)
		? null
		: `Endpoint ${parsed.method} ${parsed.path} request ${ep.request.name} has no field compatible with ${tag} port "${binding.port}"`;
}
export function typedBindingIssue(
	catalogue: HubRealTypesProjection,
	binding: TypedBindingLike
): string | null {
	const tag = bindingTag(binding);
	const missing = missingApiRequestIssue(binding, tag);
	if (missing) return missing;
	const parsed = parseApiRequest(binding.apiRequest ?? '');
	if (parsed === 'local') return null;
	if (!parsed) return `Typed binding has unproved apiRequest "${binding.apiRequest}" for ${tag}`;
	const ep = findEndpoint(catalogue, parsed.method, parsed.path);
	if (!ep)
		return `Typed binding endpoint ${parsed.method} ${parsed.path} is not in the Hub API catalogue for ${tag}`;
	if (binding.kind === 'route') return null;
	return binding.kind === 'field'
		? fieldSideIssue(ep, binding, tag, parsed)
		: requestSideIssue(ep, binding, tag, parsed);
}
function declaredPropIssue(binding: TypedBindingLike, propType: string): string | null {
	if (binding.kind === 'action')
		return propType.includes('=>')
			? null
			: `Action prop "${binding.prop}" on ${binding.component} is not a function type: ${propType}`;
	return null;
}
function endpointFieldType(
	catalogue: HubRealTypesProjection,
	binding: TypedBindingLike,
	apiRequest: string
): string | undefined {
	const parsed = parseApiRequest(apiRequest);
	const ep =
		parsed && parsed !== 'local' ? findEndpoint(catalogue, parsed.method, parsed.path) : undefined;
	if (!ep) return undefined;
	const wanted = [binding.port, binding.prop];
	const field = ep.response.fields.find((f) => wanted.some((w) => norm(w) === norm(f.name)));
	return (
		field?.typeName ?? (matchesName(wanted, typeNames(ep.response)) ? ep.response.name : undefined)
	);
}
function fieldPropIssue(
	catalogue: HubRealTypesProjection,
	binding: TypedBindingLike,
	propType: string
): string | null {
	if (!binding.apiRequest) return null;
	const fieldType = endpointFieldType(catalogue, binding, binding.apiRequest);
	if (!fieldType) return null;
	return norm(propType).includes(norm(fieldType))
		? null
		: `Field prop "${binding.prop}" type "${propType}" on ${binding.component} is incompatible with endpoint response field "${fieldType}"`;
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
	const declared = declaredPropIssue(binding, propType);
	if (declared) return declared;
	if (binding.kind !== 'field' || !binding.apiRequest) return null;
	return fieldPropIssue(catalogue, binding, propType);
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
