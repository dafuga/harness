import ts from 'typescript';
import { z } from 'zod';
import { uiVisualFixtureProps } from './factoryRunUiVisualFixture';
import { normalizeStateReach, uiStateReachSchema, type UiStateReach } from './factoryRunUiStateReach';
import { sanitizeSamplePersonNames } from './uiWiringStateFixturesValue';
import { frame, reviewedProps } from './factoryUiReviewedProps';
import { uiInstance, uiProps } from './factoryUiProps';
import {
	propsDeclaration,
	propsType
} from '../../../services/development-tooling/source-index-service/componentSyntax';

const snippet = z.strictObject({ snippetText: z.string().regex(/\S/) });
const forbiddenKeys = new Set(['__proto__', 'prototype', 'constructor']);

function failMount(reason: string): never {
	throw Object.assign(new Error(reason), { code: 'PART_REVIEW_FAILED' });
}

function escapeText(value: string) {
	return value
		.replaceAll('&', '&amp;')
		.replaceAll('<', '&lt;')
		.replaceAll('>', '&gt;')
		.replaceAll('"', '&quot;')
		.replaceAll("'", '&#39;');
}

// Data travels as JSON in the offline tester module, never as component source or inline HTML.
function literal(data: unknown) {
	return JSON.stringify(JSON.stringify(data)).replaceAll('<', '\\u003c').replaceAll('>', '\\u003e');
}

function hasChild(fields: ReturnType<typeof uiProps>) {
	return fields.some((f) => f.name === 'children' && f.type === 'Snippet' && !f.optional);
}
function isSnippet(value: unknown) {
	return value && typeof value === 'object' && 'snippetText' in value;
}
function isPlainObject(value: unknown): value is Record<string, unknown> {
	return !!value && typeof value === 'object' && !Array.isArray(value);
}
function assertNoForbiddenKeys(value: unknown, depth = 0): void {
	if (depth > 32) failMount('Visual fixture prop exceeds maximum nesting depth');
	if (Array.isArray(value)) {
		for (const item of value) assertNoForbiddenKeys(item, depth + 1);
		return;
	}
	if (!isPlainObject(value)) return;
	for (const key of Object.keys(value)) {
		if (forbiddenKeys.has(key)) failMount('Unsafe visual fixture prop key');
		assertNoForbiddenKeys(value[key], depth + 1);
	}
}
function splitTopLevelUnion(type: string): string[] {
	const parts: string[] = [];
	let braceDepth = 0;
	let parenDepth = 0;
	let start = 0;
	for (let i = 0; i < type.length; i++) {
		const ch = type[i];
		if (ch === '{') braceDepth++;
		else if (ch === '}') braceDepth--;
		else if (ch === '(') parenDepth++;
		else if (ch === ')') parenDepth--;
		else if (braceDepth === 0 && parenDepth === 0 && type.slice(i, i + 3) === ' | ') {
			parts.push(type.slice(start, i));
			start = i + 3;
			i += 2;
		}
	}
	parts.push(type.slice(start));
	return parts;
}
export function matchesFieldType(type: string, value: unknown): boolean {
	if (type.includes('=>') || type === 'void' || type === 'undefined') return false;
	const union = splitTopLevelUnion(type);
	if (union.length > 1) return union.some((part) => matchesFieldType(part, value));
	if (type === 'string') return typeof value === 'string';
	if (type === 'number') return typeof value === 'number' && Number.isFinite(value);
	if (type === 'boolean') return typeof value === 'boolean';
	if (type === 'null') return value === null;
	if (type === 'true' || type === 'false') return value === (type === 'true');
	if (type.startsWith('"') && type.endsWith('"'))
		return typeof value === 'string' && JSON.stringify(value) === type;
	if (/^-?\d+(?:\.\d+)?$/.test(type)) return typeof value === 'number' && String(value) === type;
	if (type.endsWith('[]'))
		return Array.isArray(value) && value.every((item) => matchesFieldType(type.slice(0, -2), item));
	if (type.startsWith('{') && type.endsWith('}')) return isPlainObject(value);
	return value !== null && value !== undefined;
}
function isEmptyFixtureValue(value: unknown): boolean {
	return value === '' || value === null || value === undefined || (Array.isArray(value) && value.length === 0);
}

function importedTypePropNames(source: string): ReturnType<typeof uiProps> | undefined {
	const file = uiInstance(source);
	if (!file) return undefined;
	const node = propsDeclaration(file);
	if (!node || !ts.isObjectBindingPattern(node.name)) return undefined;
	const typeNode = propsType(node);
	if (!typeNode || !ts.isTypeReferenceNode(typeNode) || !ts.isIdentifier(typeNode.typeName))
		return undefined;
	const typeName = typeNode.typeName.text;
	const imported = file.statements.some((stmt) => {
		if (!ts.isImportDeclaration(stmt) || !ts.isStringLiteral(stmt.moduleSpecifier)) return false;
		const spec = stmt.moduleSpecifier.text;
		if (!/^\.\/[\w.-]+\.types(?:\.ts)?$/.test(spec)) return false;
		const named = stmt.importClause?.namedBindings;
		if (!named || !ts.isNamedImports(named)) return false;
		return named.elements.some((el) => el.name.text === typeName);
	});
	if (!imported) return undefined;
	const result: ReturnType<typeof uiProps> = [];
	for (const entry of node.name.elements) {
		if (entry.dotDotDotToken) return undefined;
		const keyNode = entry.propertyName ?? entry.name;
		if (!ts.isIdentifier(keyNode)) return undefined;
		const allowsNull = entry.initializer?.kind === ts.SyntaxKind.NullKeyword;
		result.push({ name: keyNode.text, type: allowsNull ? 'unknown | null' : 'unknown', optional: true });
	}
	return result.length ? result : undefined;
}

function resolveMountFields(
	target: string,
	source: string,
	resolvedFields?: ReturnType<typeof uiProps>
): ReturnType<typeof uiProps> {
	const reviewed = reviewedProps(target, source);
	if (reviewed) return reviewed;
	if (resolvedFields) return resolvedFields;
	try {
		return uiProps(source);
	} catch (error) {
		const fallback = importedTypePropNames(source);
		if (fallback) return fallback;
		throw error;
	}
}

function mountData(
	target: string,
	source: string,
	selected: unknown,
	resolvedFields?: ReturnType<typeof uiProps>,
	stateLabel = 'default',
	skipShellPathnameDefault = false
) {
	assertNoForbiddenKeys(selected);
	const parsed = z.record(z.string(), z.json()).safeParse(selected);
	if (!parsed.success) failMount('Invalid visual fixture props');
	const props = parsed.data;
	const fields = resolveMountFields(target, source, resolvedFields);
	const snippets: string[] = [];
	for (const [name, value] of Object.entries(props)) {
		const field = fields.find((f) => f.name === name);
		if (!field || forbiddenKeys.has(name)) failMount('Undeclared visual fixture prop');
		if (field.type === 'Snippet') {
			if (!field.optional) failMount('Required snippet prop cannot be mocked');
			const parsedSnippet = snippet.safeParse(value);
			if (!parsedSnippet.success) failMount('Invalid snippet visual fixture prop');
			props[name] = escapeText(parsedSnippet.data.snippetText);
			snippets.push(name);
		} else if (isSnippet(value) || !matchesFieldType(field.type, value)) {
			const received = value === null ? 'null' : Array.isArray(value) ? 'array' : typeof value;
			failMount(
				`Visual fixture prop type mismatch (state="${stateLabel}", prop="${name}", expected="${field.type}", received="${received}")`
			);
		}
	}
	for (const field of fields) {
		if (target === frame && field.name === 'children') continue;
		if (!field.optional && field.type !== 'Snippet' && !Object.hasOwn(props, field.name)) {
			failMount('Missing required visual fixture prop');
		}
	}
	if (target === frame) {
		if (!hasChild(fields)) failMount('Missing HubFrame children snippet');
		props.children = 'Child content';
		snippets.push('children');
	}
	if (
		!skipShellPathnameDefault &&
		target.endsWith('Shell.svelte') &&
		fields.some((f) => f.name === 'pathname') &&
		!Object.hasOwn(props, 'pathname')
	) {
		props.pathname = '/home';
	}
	return { props: sanitizeSamplePersonNames(props), snippets };
}

function boundOperationActionProps(
	request: Record<string, unknown>,
	target: string,
	fields: ReturnType<typeof uiProps>
): string[] {
	const prepared = request['prepared-targets'];
	if (!Array.isArray(prepared)) return [];
	const isPage = target.includes('/pages/');
	const rows = prepared.filter(
		(entry) =>
			entry &&
			typeof entry === 'object' &&
			typeof (entry as Record<string, unknown>).content === 'string' &&
			(isPage || (entry as Record<string, unknown>).path === target)
	) as Array<{ path?: string; content: string }>;
	if (!rows.length) return [];
	const fieldNames = new Set(fields.map((f) => f.name));
	const actions: string[] = [];
	for (const row of rows) {
		for (const line of row.content.split('\n')) {
			const m = /^\s*([A-Za-z_]\w*)\s*->\s*([A-Za-z_][\w-]*)\.([A-Za-z_][\w-]*)\s*$/.exec(line);
			if (!m) continue;
			const [, prop, factory] = m;
			if (factory === 'ui-local' || factory === 'route') continue;
			if (!fieldNames.has(prop)) continue;
			const field = fields.find((f) => f.name === prop);
			if (field && (field.type.includes('=>') || field.type === 'unknown')) {
				actions.push(prop);
			}
		}
	}
	return [...new Set(actions)];
}

function extractStateReach(request: Record<string, unknown>): UiStateReach | undefined {
	const vf = request.visualFixture;
	const raw =
		vf && typeof vf === 'object'
			? ((vf as Record<string, unknown>).reach ??
				((vf as Record<string, unknown>).planState &&
				typeof (vf as Record<string, unknown>).planState === 'object'
					? ((vf as Record<string, unknown>).planState as Record<string, unknown>).reach
					: undefined))
			: undefined;
	if (raw === undefined) return undefined;
	const parsed = uiStateReachSchema.safeParse(raw);
	return parsed.success ? parsed.data : undefined;
}

/** Resolve the separately shipped fixture verifier only for a bound fixture. Never fall back on refusal. */
export async function uiPartMount(
	request: Record<string, unknown>,
	target: string,
	source: string,
	pageSlot = false,
	resolvedFields?: ReturnType<typeof uiProps>
) {
	const mountTarget = pageSlot ? 'document.querySelector("[data-page-slot]")' : 'document.body';
	const component = 'import App from "/' + target + '";';
	if (request.visualFixture === undefined) {
		return {
			fixture: false,
			entry:
				'import {mount} from "svelte"; ' + component + ' mount(App,{target:' + mountTarget + '});'
		};
	}
	const selected: unknown = uiVisualFixtureProps(request);
	const state = typeof request.state === 'string' && request.state.trim() ? request.state.trim() : 'default';
	const appStatePathname =
		typeof request.appStatePathname === 'string'
			? request.appStatePathname
			: isPlainObject(request.visualFixture) && typeof request.visualFixture.appStatePathname === 'string'
				? request.visualFixture.appStatePathname
				: undefined;
	const skipShellPathnameDefault =
		appStatePathname !== undefined || state === 'routeFallbackFromAppState';
	const { props, snippets } = mountData(target, source, selected, resolvedFields, state, skipShellPathnameDefault);
	const fields = resolveMountFields(target, source, resolvedFields);
	const reach = extractStateReach(request);
	const normalizedReach = reach ? normalizeStateReach(reach) : undefined;
	const actionSpies = boundOperationActionProps(request, target, fields).filter(
		(name) => !Object.hasOwn(props, name)
	);
	if (normalizedReach) {
		for (const act of normalizedReach.actions) {
			if (!actionSpies.includes(act.prop) && !Object.hasOwn(props, act.prop)) {
				actionSpies.push(act.prop);
			}
		}
	}
	const appStateSetup =
		appStatePathname !== undefined
			? `globalThis.__harnessAppStatePathname=${JSON.stringify(appStatePathname)};`
			: 'delete globalThis.__harnessAppStatePathname;';
	const reachActionsSpec = normalizedReach ? normalizedReach.actions : null;
	const entry = `import {mount,createRawSnippet} from "svelte"; ${component}
 ${appStateSetup}
 window.__harnessActionCalls=0;
 window.__harnessActionLog=[];
 window.__harnessUnstubbedActionCalls=[];
 const props=JSON.parse(${literal(props)});
 for(const name of JSON.parse(${literal(snippets)})){
 const text=props[name];
 props[name]=createRawSnippet(()=>({render:()=>"<span>"+text+"</span>"}));
 }
 const reachActions=JSON.parse(${literal(reachActionsSpec)});
 const reachActionMap=Array.isArray(reachActions)?Object.fromEntries(reachActions.map(a=>[a.prop,a])):null;
 for(const name of JSON.parse(${literal(actionSpies)})){
 props[name]=(...args)=>{
 window.__harnessActionCalls=(window.__harnessActionCalls||0)+1;
 window.__harnessActionLog.push({prop:name,args,argTypes:args.map(a=>a===null?'null':typeof a==='object'&&a?.constructor?.name?a.constructor.name:typeof a)});
 if(reachActionMap){
 const spec=reachActionMap[name];
 if(!spec){
 window.__harnessUnstubbedActionCalls.push(name);
 throw new Error("Unstubbed declared action called: "+name);
 }
 if(spec.outcome==="pending") return new Promise(()=>{});
 if(spec.outcome==="rejects") return Promise.reject(new Error(spec.rejectMessage||"Action rejected"));
 return Promise.resolve(spec.resolveValue!==undefined?spec.resolveValue:{ok:true});
 }
 return Promise.resolve({ok:true});
 };
 }
 mount(App,{target:${mountTarget},props});`;
	const stateRaw = typeof request.state === 'string' ? request.state.trim() : '';
	const propValues = Object.values(props);
	const allowEmpty =
		!pageSlot && stateRaw === 'empty' && propValues.length > 0 && propValues.every(isEmptyFixtureValue);
	return {
		fixture: true,
		allowEmpty,
		entry,
		...(reach ? { reach } : {}),
		mount:
			pageSlot ||
			target.endsWith('Shell.svelte') ||
			target.endsWith('/VaultRequests.svelte') ||
			target === 'packages/hub/src/components/projects-sessions/VaultChief.svelte'
				? { target, props }
				: undefined
	};
}
