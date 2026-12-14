// @harness-uid u_kw7hf3onif
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { withStaticRouteFixtures } from './uiWiringStateFixturesValue';
import { inventoryItems, rebindComponentPath } from './uiWiringInventory';
import { collectionsCommandIssues, correctCollectionBindings, correctCollectionInventory } from './uiWiringCollections';
import { collectDomainIssues } from './domainRegistryPlan';
import { projectHubRealTypes } from './factoryHubRealTypes';
import { compositionIssues, compositionSpecFor } from './uiWiringComposition';
import { validHubRouteIssues, writeOnSelectionControlIssues } from './uiWiringBoundElement';
import { homeBindings, homeInventory } from './uiHomeOperationBindings';
import { needsInventory } from './uiWiringNeedsCommand';
import { needsPlanAdjustment } from './uiWiringNeedsTyped';
import { type PlanCatalogue, type PlanRow, type PlanRowContext, resolvePlannedRow } from './uiWiringPlanPorts';
import { hubCataloguePresent, typedCatalogue } from './uiWiringTypedBind';
import { annotatedViewSchema, stateThumbnailSchema } from './uiWiringViews';
import { designViewportSchema } from './uiWiringDesign';
import { componentSlotMapSchema } from './uiWiringSlotMap';
import { ensureRouteParamBindings, missingRouteParamIssues } from './uiWiringRouteParams';
import { explorerPlanIssues } from './uiWiringExplorerChecks';
import { normalizeProposalPlan } from './uiWiringReplayNormalize';

export const uiStates = ['loading', 'empty', 'error', 'populated', 'disabled', 'offline', 'pending approval'];
export const HUB_FEEDBACK_DEFAULT_NOTE = 'Screenshot feedback';
export const feedbackNoteOrDefault = (note?: string | null): string => (note?.trim() ? note.trim() : HUB_FEEDBACK_DEFAULT_NOTE);
const BROWSER_AUTH_CLIENT = 'packages/hub/src/utils/accounts-access/browserAuth.ts';
type HubSpec = { name: string; re: RegExp; component: string; prop: string; factory: string; step: string; port: string; apiRequest: string; inputs: readonly string[]; isAction: (r: PlanRow, n: number) => boolean };
const HUB_SPECS: readonly HubSpec[] = [
	{ name: 'HubSignIn', re: /(?:^|\/)HubSignIn(?:\.svelte)?$/, component: 'packages/reports/src/built/components/HubSignIn.svelte', prop: 'signInGoogle', factory: 'SignInGoogle', step: 'sign-in-google', port: 'credential', apiRequest: 'POST /api/auth/google', inputs: ['credential', 'csrf'], isAction: (r, n) => r.kind === 'action' && (n === 1 || /(?:google|sign[-_ ]?in)/i.test(`${r.selector} ${r.label} ${r.prop}`)) },
	{ name: 'HubChiefOfStaff', re: /(?:^|\/)HubChiefOfStaff(?:\.svelte)?$/, component: 'packages/reports/src/built/components/HubChiefOfStaff.svelte', prop: 'sendChiefMessage', factory: 'SendChiefMessage', step: 'send-chief-message', port: 'text', apiRequest: 'POST /api/hub-home/chat', inputs: ['id', 'text'], isAction: (r) => r.kind === 'action' && /(?:^|\.)send(?=$|[.\s#:[])/i.test(r.selector) },
	{ name: 'ChiefOfStaffWidget', re: /(?:^|\/)ChiefOfStaffWidget(?:\.svelte)?$/, component: 'packages/reports/src/built/components/ChiefOfStaffWidget.svelte', prop: 'sendChiefMessage', factory: 'SendChiefMessage', step: 'send-chief-message', port: 'text', apiRequest: 'POST /api/hub-home/chat', inputs: ['id', 'text'], isAction: (r) => r.kind === 'action' && /(?:^|\.)(?:cos-)?send/i.test(r.selector) },
	{ name: 'HubFeedback', re: /(?:^|\/)HubFeedback(?:\.svelte)?$/, component: 'packages/reports/src/built/components/HubFeedback.svelte', prop: 'submitFeedback', factory: 'SubmitFeedback', step: 'submit-feedback', port: 'screenshot', apiRequest: 'POST /api/feedback', inputs: ['screenshot', 'note', 'path'], isAction: (r) => r.kind === 'action' && /(?:^|\.)primary(?=$|[.\s#:[])/i.test(r.selector) },
	{ name: 'FeedbackWidget', re: /(?:^|\/)FeedbackWidget(?:\.svelte)?$/, component: 'packages/reports/src/built/components/FeedbackWidget.svelte', prop: 'submitFeedback', factory: 'SubmitFeedback', step: 'submit-feedback', port: 'screenshot', apiRequest: 'POST /api/feedback', inputs: ['screenshot', 'note', 'path'], isAction: (r) => r.kind === 'action' && /(?:^|\.)(?:primary|btn-send)(?=$|[.\s#:[])/i.test(r.selector) }
];
const label = z.string().trim().min(1).max(240);
const identifier = z.string().regex(/^[A-Za-z_$][\w$]{0,79}$/).refine((s) => !['constructor', 'prototype', '__proto__'].includes(s));
const component = z.string().regex(/^(?:packages\/[\w-]+\/)?src\/(?:[\w-]+\/)*[A-Za-z]\w*\.svelte$/);
const binding = z.object({
	kind: z.enum(['action', 'field', 'route']), selector: label, label, component, prop: identifier,
	factory: label, step: label, port: label, route: label.optional(), apiRequest: label.optional()
});
export const stateReachAction = z.strictObject({
	prop: identifier,
	outcome: z.enum(['pending', 'resolves', 'rejects']),
	resolveValue: z.json().optional(),
	rejectMessage: label.optional(),
	expectedCalls: z.number().int().min(0).max(20).optional(),
	expectedPayloadKeys: z.array(identifier).max(20).optional(),
	expectedPayloadValues: z.record(identifier, z.json()).optional()
});
export const stateReach = z.strictObject({
	clicks: z
		.array(
			z.strictObject({
				selector: label,
				nth: z.number().int().min(0).max(50).optional(),
				doubleClick: z.boolean().optional(),
				fill: z.string().max(400).optional(),
				press: z.string().min(1).max(32).optional(),
				drag: z
					.strictObject({
						from: z.tuple([z.number(), z.number()]),
						to: z.tuple([z.number(), z.number()])
					})
					.optional()
			})
		)
		.min(1)
		.max(12),
	action: stateReachAction.optional(),
	actions: z.array(stateReachAction).max(10).optional(),
	expectedActionCalls: z.number().int().min(0).max(20).optional(),
	expectedPayloadKeys: z.array(identifier).max(20).optional(),
	expectDisabledBefore: z.array(label).max(12).optional(),
	expectDisabledAfter: z.array(label).max(12).optional(),
	expectValuesAfter: z.array(z.strictObject({ selector: label, value: z.string().max(400) })).max(12).optional(),
	expectClosedAfter: z.array(label).max(12).optional(),
	expectFocusedAfter: label.optional()
});
const state = z.union([
	z.strictObject({
		name: label,
		when: label,
		shows: label,
		fixtureProps: z.record(component, z.record(identifier, z.json())).optional(),
		reach: stateReach.optional()
	}),
	z.strictObject({ name: label, notApplicable: label })
]);
export const proposal = z.object({ bindings: z.array(binding).max(500), states: z.array(state).max(80) });
const sha = z.string().regex(/^[a-f0-9]{64}$/);
const componentSummary = z.strictObject({ component, actions: z.array(z.string()).max(250), fields: z.array(z.string()).max(250), missingFactories: z.array(label).max(100) });
export const wiring = z.strictObject({
	version: z.literal(1), target: label, kind: z.enum(['page', 'component']).optional(), model: z.string().trim().min(1).max(160).optional(),
	inventory: z.array(z.object({ kind: z.enum(['action', 'field', 'route']), selector: label, label })).max(1000),
	bindings: z.array(binding.extend({ module: z.string().min(1).max(512), moduleSha256: sha.nullable(), definitionSha256: sha.nullable() })).max(500),
	components: z.array(componentSummary).max(200).optional(), views: z.array(annotatedViewSchema).max(60).optional(),
	stateThumbnails: z.array(stateThumbnailSchema).max(40).optional(), design: z.array(designViewportSchema).max(6).optional(), slotMaps: z.array(componentSlotMapSchema).max(40).optional(), states: z.array(state).max(80), issues: z.array(z.string()).max(2000)
});

const hubSpecFor = (target: string) => HUB_SPECS.find((s) => s.re.test(target.trim()));
const isPageHeadingTarget = (target: string) => /(?:^|\/)PageHeading(?:\.svelte)?$/.test(target.trim());
const PAGE_HEADING_BUILT = 'packages/reports/src/built/components/PageHeading.svelte';
export const isHubComponentTarget = (target: string): boolean => Boolean(hubSpecFor(target)) || isPageHeadingTarget(target);
export function hubComponentPath(root: string, target: string): string | undefined {
	if (isPageHeadingTarget(target)) return PAGE_HEADING_BUILT;
	const spec = hubSpecFor(target);
	if (!spec) return undefined;
	const found = rebindComponentPath(root, `src/components/${spec.name}.svelte`, false);
	return found?.startsWith('packages/reports/src/built/components/') ? found : spec.component;
}
export function correctHubComponentBindings<T extends PlanRow>(root: string, target: string, rows: readonly T[]): T[] {
	if (isPageHeadingTarget(target)) {
		const mapped = rows.map((row) => ({ ...row, component: PAGE_HEADING_BUILT, factory: 'ui-local', step: row.prop, port: row.prop, apiRequest: 'local only' }));
		if (!mapped.some((r) => r.selector === 'h1#ny-title' || r.prop === 'title'))
			mapped.unshift({ kind: 'field', selector: 'h1#ny-title', label: 'title', component: PAGE_HEADING_BUILT, prop: 'title', factory: 'ui-local', step: 'title', port: 'title', apiRequest: 'local only' } as T);
		return mapped;
	}
	const spec = hubSpecFor(target);
	if(target==='HubPagesShell')return rows.map(row=>{
 if(row.kind==='route')return row;
 if(row.kind==='action'&&/#scope-(work|personal)/.test(row.selector))return {...row,factory:'SetScope',step:'set-scope',port:'scope',apiRequest:'POST /api/hub-personal'};
 if(row.kind==='field'&&row.selector.includes('.avatar'))return {...row,factory:'ReadSession',step:'read-session',port:'request',apiRequest:'GET /api/auth/status'};
 if(/#(?:scope-work|scope-personal|account-btn|chief-btn|nav-more)|^div[.]scope$/.test(row.selector))return {...row,factory:'ui-local',step:row.prop,port:row.prop,apiRequest:'local only'};
 return row;
 });
 if (!spec) return [...rows];
	const comp = hubComponentPath(root, target) ?? spec.component;
	if (spec.name === 'FeedbackWidget') {
		const mapped = rows
			.filter((row) => !(row.kind === 'field' && row.selector === 'textarea#feedback-note'))
			.map((row) => {
				if (spec.isAction(row, rows.length))
					return { ...row, component: comp, prop: spec.prop, factory: spec.factory, step: spec.step, port: spec.port, apiRequest: spec.apiRequest };
				if (row.kind === 'action' && row.selector === 'button.trigger')
					return { ...row, component: comp, label: 'Capture page', prop: 'capturePage', factory: 'ui-local', step: 'capture-page', port: 'capturePage', apiRequest: 'local only' };
				return { ...row, component: comp, factory: 'ui-local', apiRequest: 'local only' };
			}) as T[];
		const ensure = (row: PlanRow) => {
			if (!mapped.some((r) => r.prop === row.prop)) mapped.push(row as T);
		};
		ensure({ kind: 'field', selector: 'main', label: 'Sample mode', component: comp, prop: 'sampleMode', factory: 'ui-local', step: 'sample-mode', port: 'sampleMode', apiRequest: 'local only' });
		ensure({ kind: 'field', selector: 'main .shot-bar, main', label: 'Current path', component: comp, prop: 'path', factory: 'ui-local', step: 'path', port: 'path', apiRequest: 'local only' });
		ensure({ kind: 'action', selector: 'button.trigger', label: 'Capture page', component: comp, prop: 'capturePage', factory: 'ui-local', step: 'capture-page', port: 'capturePage', apiRequest: 'local only' });
		ensure({ kind: 'action', selector: '.shot', label: 'Crop screenshot', component: comp, prop: 'cropScreenshot', factory: 'ui-local', step: 'crop-screenshot', port: 'cropScreenshot', apiRequest: 'local only' });
		return mapped;
	}
	if (spec.name === 'ChiefOfStaffWidget') {
		const mapped = rows.map((row) => {
			if (spec.isAction(row, rows.length))
				return { ...row, component: comp, prop: spec.prop, factory: spec.factory, step: spec.step, port: spec.port, apiRequest: spec.apiRequest };
			if (row.selector.includes('cos-close-btn'))
				return { ...row, kind: 'action', component: comp, prop: 'close', factory: 'ui-local', step: 'close', port: 'close', apiRequest: 'local only' };
			if (row.selector.includes('cos-composer-input')) {
				const prop = row.kind === 'action' ? 'onDraftChange' : 'draft';
				return { ...row, component: comp, prop, factory: 'ui-local', step: prop, port: prop, apiRequest: 'local only' };
			}
			if (row.prop === 'messages' || row.selector.includes('cos-messages'))
				return { ...row, kind: 'field', selector: 'div.cos-messages', component: comp, prop: 'messages', factory: 'ReadChiefMessages', step: 'read-chief-messages', port: 'messages', apiRequest: 'GET /api/chief/messages' };
			if (row.prop === 'session' || row.selector.includes('cos-widget-header'))
				return { ...row, kind: 'field', selector: 'header.cos-widget-header', component: comp, prop: 'session', factory: 'ReadSession', step: 'read-session', port: 'request', apiRequest: 'GET /api/auth/status' };
			if (row.prop === 'computers' || row.selector.includes('cos-widget-status'))
				return { ...row, kind: 'field', selector: 'span.cos-widget-status', component: comp, prop: 'computers', factory: 'ReadComputers', step: 'read-computers', port: 'computers', apiRequest: 'GET /api/remote/hosts' };
			return { ...row, component: comp, factory: 'ui-local', apiRequest: 'local only' };
		}) as T[];
		const ensure = (row: PlanRow) => {
			if (!mapped.some((r) => r.prop === row.prop)) mapped.push(row as T);
		};
		ensure({ kind: 'field', selector: 'div.cos-messages', label: 'Chief of Staff messages', component: comp, prop: 'messages', factory: 'ReadChiefMessages', step: 'read-chief-messages', port: 'messages', apiRequest: 'GET /api/chief/messages' });
		ensure({ kind: 'field', selector: 'header.cos-widget-header', label: 'Owner session', component: comp, prop: 'session', factory: 'ReadSession', step: 'read-session', port: 'request', apiRequest: 'GET /api/auth/status' });
		ensure({ kind: 'field', selector: 'span.cos-widget-status', label: 'Linked Macs', component: comp, prop: 'computers', factory: 'ReadComputers', step: 'read-computers', port: 'computers', apiRequest: 'GET /api/remote/hosts' });
		ensure({ kind: 'action', selector: 'textarea.cos-composer-input', label: 'Edit message draft', component: comp, prop: 'onDraftChange', factory: 'ui-local', step: 'onDraftChange', port: 'onDraftChange', apiRequest: 'local only' });
		ensure({ kind: 'field', selector: 'textarea.cos-composer-input', label: 'Message draft', component: comp, prop: 'draft', factory: 'ui-local', step: 'draft', port: 'draft', apiRequest: 'local only' });
		return mapped;
	}
	const actionCount = rows.filter((r) => r.kind === 'action').length;
	return rows.map((row) => {
		const nextComp = spec.re.test(row.component) ? comp : row.component;
		if (spec.isAction(row, actionCount))
			return { ...row, component: comp, prop: spec.prop, factory: spec.factory, step: spec.step, port: spec.port, apiRequest: spec.apiRequest };
		if (spec.name !== 'HubSignIn') return { ...row, component: nextComp, factory: 'ui-local', apiRequest: 'local only' };
		return nextComp === row.component ? row : { ...row, component: nextComp };
	});
}
export function rebindHubComponentStates<T extends z.infer<typeof state>>(root: string, target: string, states: T[]): T[] {
	const spec = hubSpecFor(target);
	if (!spec) return states;
	const comp = hubComponentPath(root, target) ?? spec.component;
	return states.map((entry) => {
		if (!('fixtureProps' in entry) || !entry.fixtureProps) return entry;
		const next = Object.fromEntries(Object.entries(entry.fixtureProps).map(([k, v]) => [spec.re.test(k) ? comp : k, v]));
		return { ...entry, fixtureProps: next };
	});
}
function checkHubStepInputs(root: string, spec: HubSpec, issues: string[]): boolean {
	const defPath = join(root, 'designs/factories', spec.factory, 'factory.json');
	if (!existsSync(defPath)) return false;
	try {
		const def = JSON.parse(readFileSync(defPath, 'utf8')) as { steps?: Array<{ id?: string; inputs?: unknown }> };
		const inputs = Array.isArray(def.steps?.find((s) => s.id === spec.step)?.inputs) ? (def.steps!.find((s) => s.id === spec.step)!.inputs as unknown[]) : [];
		if (spec.inputs.every((name) => inputs.includes(name))) return true;
		const list = spec.inputs.length === 2 ? `both ${spec.inputs[0]} and ${spec.inputs[1]}` : `${spec.inputs.slice(0, -1).join(', ')} and ${spec.inputs.at(-1)}`;
		issues.push(`${spec.factory}.${spec.step} must declare ${list} inputs`);
		return false;
	} catch {
		issues.push(`${spec.factory} factory definition is unreadable`);
		return false;
	}
}
const hasReqStrings = (fields: Array<{ name: string; optional: boolean; typeText: string }>, names: readonly string[]) =>
	names.every((n) => fields.some((f) => f.name === n && !f.optional && f.typeText === 'string'));
function verifyHubSignInAuth(root: string, catalogue: PlanCatalogue, issues: string[]): PlanCatalogue {
	if (!existsSync(join(root, BROWSER_AUTH_CLIENT))) {
		if (hubCataloguePresent(root)) issues.push(`HubSignIn requires ${BROWSER_AUTH_CLIENT} to verify POST /api/auth/google`);
		return catalogue;
	}
	try {
		const auth = projectHubRealTypes(root, { entryFiles: [BROWSER_AUTH_CLIENT] });
		const ep = auth.endpoints.find((e) => e.method === 'POST' && e.path === '/api/auth/google');
		if (!ep || !hasReqStrings(ep.request?.fields ?? [], ['credential', 'csrf'])) {
			issues.push('HubSignIn BrowserAuth POST /api/auth/google must type required credential and csrf strings');
			return catalogue;
		}
		if (!catalogue) return auth;
		const existing = new Set(catalogue.endpoints.map((e) => `${e.method} ${e.path}`));
		const extra = auth.endpoints.filter((e) => !existing.has(`${e.method} ${e.path}`));
		return extra.length ? { ...catalogue, endpoints: [...catalogue.endpoints, ...extra] } : catalogue;
	} catch (cause) {
		issues.push('HubSignIn BrowserAuth client unresolved: ' + (cause instanceof Error ? cause.message : String(cause)));
		return catalogue;
	}
}
function verifyHubComponentApi(root: string, target: string, catalogue: PlanCatalogue, issues: string[]): PlanCatalogue {
	if(target==='HubPagesShell')return verifyHubSignInAuth(root,catalogue,issues);
 const spec = hubSpecFor(target);
 if (!spec) return catalogue;
	const stepOk = checkHubStepInputs(root, spec, issues);
	if (spec.name === 'HubSignIn') return verifyHubSignInAuth(root, catalogue, issues);
	if (!catalogue) return catalogue;
	if (spec.name === 'HubChiefOfStaff' || spec.name === 'ChiefOfStaffWidget') {
		const ep = catalogue.endpoints.find((e) => e.method === 'POST' && e.path === '/api/hub-home/chat');
		if (!ep || !hasReqStrings(ep.request?.fields ?? [], ['id', 'text']))
			issues.push('HubChiefOfStaff POST /api/hub-home/chat must type required id and text strings');
		return catalogue;
	}
	if (!stepOk || catalogue.endpoints.some((e) => e.method === 'POST' && e.path === '/api/feedback')) return catalogue;
	issues.push('Missing typed feedback client POST /api/feedback');
 return catalogue;
}
function unique(keys: string[], issues: string[]) {
	const seen = new Set<string>();
	for (const key of keys) {
		if (seen.has(key)) issues.push('Duplicate ' + key);
		seen.add(key);
	}
}
const FILTER_OR_TAB_SELECTOR_RE =
	/\b(?:filter|tab)\b|data-filter|role=["']tab["']|#pg-(?:all|reads|writes|pending|history|tracker|claude|change-history|apps)/i;
const FILTER_OR_TAB_LABEL_RE =
	/^(?:all(?:\s+\w+)?|reads|writes|pending|history|tracker|claude|change history)$/i;
const ROW_PARAM_ROUTE_RE = /:(?:partid|itemid|taskid)\b/i;
const ROW_CONTROL_SELECTOR_RE = /\b(?:li|tr|article|tile|card|row|grid)\b|(?:open|view)-?task/i;

/** Reject parameterized row routes bound to non-row controls such as filters or tabs. */
export function rowRouteIssues(
	bindings: readonly Pick<PlanRow, 'kind' | 'selector' | 'label' | 'step' | 'route'>[]
): string[] {
	const issues: string[] = [];
	for (const b of bindings) {
		if (b.kind !== 'route') continue;
		const route = b.route ?? b.step;
		if (!/:[A-Za-z]\w*/.test(route)) continue;
		const isFilterOrTab = FILTER_OR_TAB_SELECTOR_RE.test(b.selector) || FILTER_OR_TAB_LABEL_RE.test(b.label.trim());
		const isRowControl = !isFilterOrTab && ROW_CONTROL_SELECTOR_RE.test(b.selector);
		const isRowRoute = ROW_PARAM_ROUTE_RE.test(route) || /^\/tasks\/:id$/i.test(route);
		if (isRowRoute && (!isRowControl || isFilterOrTab)) {
			issues.push(
				`Route ${route} has a row parameter and cannot bind to non-row control ${b.selector} (${b.label}); use ui-local for filters and tabs`
			);
		}
	}
	return issues;
}

const UI_LOCAL_DATA_PROP_RE =
	/^(?:cards|plans|tasks|agents|agent|projects|project|requests|runs|scheduled|reminders|asks|items|screenshots|part|detail|apps)$/i;

const PAGE_OWN_ROUTE: Record<string, string> = {
	home: '/home',
	tasks: '/tasks',
	plans: '/plans',
	projects: '/projects',
	agents: '/agents',
	scheduled: '/scheduled',
	vault: '/vault',
	reminders: '/reminders',
	settings: '/settings',
	projectdetail: '/projects/:id',
	taskdetail: '/tasks/:id'
};

/** Reject route bindings that link a page to itself (e.g. Open steps -> /plans on HubPlansPage). */
export function selfRouteIssues(
	target: string,
	bindings: readonly Pick<PlanRow, 'kind' | 'selector' | 'label' | 'step' | 'route'>[]
): string[] {
	const key = target.trim().replace(/^Hub/, '').replace(/Page$/, '').toLowerCase();
	const own = PAGE_OWN_ROUTE[key];
	if (!own) return [];
	const issues: string[] = [];
	for (const b of bindings) {
		if (b.kind !== 'route') continue;
		const route = (b.route ?? b.step).trim().toLowerCase().replace(/\/+$/, '') || '/';
		if (route === own && !/\.ex-tab-active\b/i.test(b.selector)) {
			issues.push(
				`Route ${b.route ?? b.step} links ${target} to itself (${b.selector}); remove self-links or use ui-local state`
			);
		}
	}
	return issues;
}

/** Reject ui-local bindings on user-data collections or records; headings, titles, filters and tabs remain allowed. */
export function uiLocalDataIssues(
	bindings: readonly Pick<PlanRow, 'kind' | 'component' | 'prop' | 'factory'>[]
): string[] {
	const issues: string[] = [];
	for (const b of bindings) {
		if (b.kind === 'field' && b.factory === 'ui-local' && UI_LOCAL_DATA_PROP_RE.test(b.prop)) {
			issues.push(
				`Field ${b.component}.${b.prop} binds user data to ui-local; bind it to a real operation's typed result instead`
			);
		}
	}
	return issues;
}

export function coverage(items: ReturnType<typeof inventoryItems>, data: z.infer<typeof proposal>, issues: string[]) {
	unique(data.bindings.map((b) => b.component + ' ' + b.prop), issues);
	unique(data.bindings.map((b) => b.kind + ' ' + b.selector), issues);
	unique(data.states.map((s) => s.name), issues);
	for (const item of items) {
		const covered =
			data.bindings.some((b) => b.kind === item.kind && b.selector === item.selector) ||
			(item.kind === 'field' &&
				/(?:#ny-title|\bh1\b)/i.test(item.selector.trim()) &&
				data.bindings.some(
					(b) => b.kind === 'field' && b.component.endsWith('/PageHeading.svelte') && b.prop === 'title'
				)) ||
			(item.kind === 'field' &&
				/(?:^|[\s>+~])(?:textarea|input|select)(?:[.#:\[\s]|$)/i.test(item.selector.trim()) &&
				data.bindings.some(
					(b) => b.kind === 'action' && b.selector === item.selector && b.factory === 'ui-local'
				)) ||
			(item.kind === 'action' && /(?:^|[\s>+~])a\.(?:active|ex-tab-active|ex-crumb-current)\b/i.test(item.selector.trim())) ||
			((item.kind === 'action' || item.kind === 'route') && /ex-crumb[^>]*a:nth-of-type\(5\)/i.test(item.selector.trim())) ||
			(item.kind === 'action' &&
				/(?:^|[\s>+~])(?:a|article\.tile)(?:[.#:\[\s]|$)/i.test(item.selector.trim()) &&
				data.bindings.some((b) => b.kind === 'route' && b.selector === item.selector));
		if (!covered) issues.push('Unmapped ' + item.kind + ' ' + item.selector + ' (' + item.label + ')');
	}
	for (const name of uiStates)
		if (!data.states.some((s) => s.name === name)) issues.push('Describe or exclude ' + name);
	if (!data.states.some((s) => s.name === 'populated' && 'shows' in s))
		issues.push('Missing populated state');
}
function resolveTypedCatalogue(root: string, issues: string[]) {
	const typed = typedCatalogue(root);
	if (!typed) return { hasTypedError: false, catalogue: null };
	if ('error' in typed) {
		issues.push('Typed Hub API catalogue unresolved: ' + typed.error);
		return { hasTypedError: true, catalogue: null };
	}
	return { hasTypedError: false, catalogue: typed.catalogue };
}

export function planUi(root: string, target: string, inventory: unknown, input: unknown) {
	const items = inventoryItems(inventory);
	const parsed = proposal.safeParse(input);
	const issues: string[] = parsed.success ? [] : ['Missing or malformed ownership and state declarations'];
	const data = parsed.data ?? { bindings: [], states: [] };
	const adjustment = needsPlanAdjustment(target, data.bindings);
	const needsRows = adjustment?.rows ?? data.bindings;
	const effective = correctHubComponentBindings(root, target, homeBindings(target,correctCollectionBindings(target, needsRows)));
	const heading = compositionSpecFor(target)?.required.find(r => r.name === 'PageHeading')?.component;
	const detailRecord = /(?:Detail|DetailPage)$/i.test(target.trim())
		? effective.find(r => r.kind === 'field' && r.component !== heading && r.factory !== 'ui-local' && r.factory !== 'route')
		: undefined;
	for (let i = 0; heading && i < effective.length; i++) {
		const row = effective[i];
		if (row.component === heading && row.prop === 'title' && /#account-btn|\.avatar|header\.topbar|\.sidebar|\.tabbar/i.test(row.selector))
			effective[i] = { ...row, selector: 'main h1, h1#ny-title, h1' };
		if (detailRecord && effective[i].component === heading && effective[i].prop === 'title' && effective[i].factory === 'ui-local')
			effective[i] = { ...effective[i], factory: detailRecord.factory, step: detailRecord.step, port: detailRecord.port, apiRequest: detailRecord.apiRequest };
	}
	if (heading && data.states.some(s => 'fixtureProps' in s && s.fixtureProps?.[heading]?.title !== undefined)
		&& !effective.some(row => row.component === heading && row.prop === 'title')) {
		effective.push({
			kind: 'field', component: heading, selector: 'main h1, h1#ny-title, h1', label: 'Title', prop: 'title',
			factory: detailRecord?.factory ?? 'ui-local', step: detailRecord?.step ?? 'title',
			port: detailRecord?.port ?? 'title', apiRequest: detailRecord?.apiRequest ?? 'local only'
		});
	}
	if (adjustment) issues.push(...adjustment.issues);
	issues.push(...collectionsCommandIssues(target, needsRows), ...compositionIssues(target, effective));
	const inv = adjustment ? needsInventory(effective) : homeInventory(target,correctCollectionInventory(target, needsRows, items),needsRows);
	coverage(inv, { ...data, bindings: effective }, issues);
	issues.push(
		...rowRouteIssues(effective),
		...selfRouteIssues(target, effective),
		...validHubRouteIssues(effective),
		...writeOnSelectionControlIssues(effective),
		...uiLocalDataIssues(effective)
	);
	const resolved = resolveTypedCatalogue(root, issues);
	const catalogue = verifyHubComponentApi(root, target, resolved.catalogue, issues);
	const fallbackKeys = new Set<string>();
	const ctx: PlanRowContext = { root, target, hasTypedError: resolved.hasTypedError, catalogue, hasAdjustment: adjustment !== null, issues, fallbackKeys };
	const bindings = effective.flatMap((rawRow) => resolvePlannedRow(ctx, rawRow));
	issues.push(...collectDomainIssues(target, bindings, fallbackKeys));
	const rawPlan = {
		version: 1 as const, target, inventory: inv, bindings, components: componentMappings({ bindings }),
		states: withStaticRouteFixtures(rebindHubComponentStates(root, target, data.states), bindings), issues
	};
	const { plan: normalized } = normalizeProposalPlan(rawPlan);
	const { plan: withRouteParams } = ensureRouteParamBindings(normalized);
	withRouteParams.components = componentMappings({ bindings: withRouteParams.bindings });
	withRouteParams.issues.push(...missingRouteParamIssues(withRouteParams), ...explorerPlanIssues(withRouteParams));
	return wiring.parse(withRouteParams);
}

const isNonFactoryBinding = (b: { factory: string; apiRequest?: string }) =>
	b.factory === 'route' || (b.factory === 'ui-local' && b.apiRequest === 'local only');

export function componentMappings(plan: Pick<z.infer<typeof wiring>, 'bindings'>) {
	const map = new Map<string, { component: string; actions: string[]; fields: string[]; missingFactories: Set<string> }>();
	for (const b of plan.bindings) {
		const row = map.get(b.component) ?? { component: b.component, actions: [], fields: [], missingFactories: new Set<string>() };
		const entry =
			b.kind === 'route'
				? `${b.prop} -> route ${b.route ?? b.step}${b.factory !== 'route' ? ` -> ${b.factory}.${b.step}` : ''}`
				: `${b.prop} -> ${b.factory}.${b.step}`;
		if (b.kind === 'field') row.fields.push(entry);
		else row.actions.push(entry);
		if (!isNonFactoryBinding(b) && (!b.moduleSha256 || !b.definitionSha256)) row.missingFactories.add(b.factory);
		map.set(b.component, row);
	}
	return [...map.values()].map((r) => ({ component: r.component, actions: r.actions, fields: r.fields, missingFactories: [...r.missingFactories] }));
}

export function missingFactories(plan: z.infer<typeof wiring>) {
	return [...new Set(plan.bindings.filter((b) => !isNonFactoryBinding(b) && (!b.moduleSha256 || !b.definitionSha256)).map((b) => b.factory))];
}
