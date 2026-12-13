import { z } from 'zod';
import { uiVisualFixtureProps } from './factoryRunUiVisualFixture';
import { frame, reviewedProps } from './factoryUiReviewedProps';
import { uiProps } from './factoryUiProps';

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
function matchesFieldType(type: string, value: unknown): boolean {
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
function mountData(
	target: string,
	source: string,
	selected: unknown,
	resolvedFields?: ReturnType<typeof uiProps>
) {
	assertNoForbiddenKeys(selected);
	const parsed = z.record(z.string(), z.json()).safeParse(selected);
	if (!parsed.success) failMount('Invalid visual fixture props');
	const props = parsed.data;
	const fields = reviewedProps(target, source) ?? resolvedFields ?? uiProps(source);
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
			failMount('Visual fixture prop type mismatch');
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
	return { props, snippets };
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
	const { props, snippets } = mountData(target, source, selected, resolvedFields);
	const entry = `import {mount,createRawSnippet} from "svelte"; ${component}
 const props=JSON.parse(${literal(props)});
 for(const name of JSON.parse(${literal(snippets)})){
 const text=props[name];
 props[name]=createRawSnippet(()=>({render:()=>"<span>"+text+"</span>"}));
 }
 mount(App,{target:${mountTarget},props});`;
	return {
		fixture: true,
		entry,
		mount:
			pageSlot ||
			target.endsWith('/VaultRequests.svelte') ||
			target === 'packages/hub/src/components/projects-sessions/VaultChief.svelte'
				? { target, props }
				: undefined
	};
}
