import { isPlainObject, mountData, resolveMountFields } from './factoryRunUiFixtureMountData';
import { normalizeStateReach, uiStateReachSchema, type UiStateReach } from './factoryRunUiStateReach';
import { uiVisualFixtureProps } from './factoryRunUiVisualFixture';
import type { uiProps } from './factoryUiProps';

export { matchesFieldType } from './factoryRunUiFixtureMountData';

// Data travels as JSON in the offline tester module, never as component source or inline HTML.
function literal(data: unknown) {
	return JSON.stringify(JSON.stringify(data)).replaceAll('<', '\\u003c').replaceAll('>', '\\u003e');
}

function isEmptyFixtureValue(value: unknown): boolean {
	return value === '' || value === null || value === undefined || (Array.isArray(value) && value.length === 0);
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
