// @harness-uid u_2usnqjibfm
import { z } from 'zod';
import { frame, reviewedProps } from './factoryUiReviewedProps';
import { uiProps } from './factoryUiProps';

const snippet = z.strictObject({ snippetText: z.string().regex(/\S/) });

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

function mountFields(target: string, source: string) {
	return reviewedProps(target, source) ?? uiProps(source);
}
function hasChild(fields: ReturnType<typeof uiProps>) {
	return fields.some((f) => f.name === 'children' && f.type === 'Snippet' && !f.optional);
}
function isSnippet(value: unknown) {
	return value && typeof value === 'object' && 'snippetText' in value;
}
function mountData(target: string, source: string, selected: unknown) {
	const props = z.record(z.string(), z.json()).parse(selected);
	const fields = mountFields(target, source);
	const snippets: string[] = [];
	for (const [name, value] of Object.entries(props)) {
		const field = fields.find((f) => f.name === name);
		if (!field || ['__proto__', 'prototype', 'constructor'].includes(name)) throw Error();
		if (field.type === 'Snippet') {
			if (!field.optional) throw Error();
			props[name] = escapeText(snippet.parse(value).snippetText);
			snippets.push(name);
		} else if (isSnippet(value)) throw Error();
	}
	if (target === frame) {
		if (!hasChild(fields)) throw Error();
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
	state?: string
): Promise<{
	fixture: boolean;
	state?: string;
	entry: string;
	mount?: { target: string; props: Record<string, unknown> };
}> {
	const mountTarget = pageSlot ? 'document.querySelector("[data-page-slot]")' : 'document.body';
	const component = 'import App from "/' + target + '";';
	if (request.visualFixture === undefined) {
		return {
			fixture: false,
			state,
			entry: `import {mount} from "svelte"; ${component}
 mount(App,{target:${mountTarget},props:JSON.parse(${literal({ state })})});`
		};
	}
	const verifier = './factoryRunUiVisualFixture';
	const { uiVisualFixtureProps } = await import(verifier);
	const selected: unknown = uiVisualFixtureProps(request);
	const { props, snippets } = mountData(target, source, selected);
	if (state !== undefined) {
		if (snippets.includes('state')) throw Error('Cannot replace a snippet with a UI state');
		props.state = state;
	}
	const entry = `import {mount,createRawSnippet} from "svelte"; ${component}
 const props=JSON.parse(${literal(props)});
 for(const name of JSON.parse(${literal(snippets)})){
 const text=props[name];
 props[name]=createRawSnippet(()=>({render:()=>"<span>"+text+"</span>"}));
 }
 mount(App,{target:${mountTarget},props});`;
	return {
		fixture: true,
		state,
		entry,
		mount:
			pageSlot ||
			target.endsWith('/VaultRequests.svelte') ||
			target === 'packages/hub/src/components/projects-sessions/VaultChief.svelte'
				? { target, props }
				: undefined
	};
}
