import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { z } from 'zod';
import { rebindComponentPath } from './uiWiringInventory';
import { projectHubRealTypes } from './factoryHubRealTypes';
import { type PlanCatalogue, type PlanRow } from './uiWiringPlanPorts';
import { hubCataloguePresent } from './uiWiringTypedBind';
import type { HubSpec } from './uiWiringPlan.types';
import type { stateSchema } from './uiWiringPlanSchema';
import { tasksBoardDefaultBindings } from './uiWiringTasksBoardStates';
import { draftReplyCardDefaultBindings, isDraftReplyCardTarget } from './uiWiringDraftReplyStates';
import { draftEditorDefaultBindings, isDraftEditorTarget } from './uiWiringDraftEditorStates';

const BROWSER_AUTH_CLIENT = 'packages/hub/src/utils/accounts-access/browserAuth.ts';
const PAGE_HEADING_BUILT = 'packages/reports/src/built/components/PageHeading.svelte';

const HUB_SPECS: readonly HubSpec[] = [
	{ name: 'HubSignIn', re: /(?:^|\/)HubSignIn(?:\.svelte)?$/, component: 'packages/reports/src/built/components/HubSignIn.svelte', prop: 'signInGoogle', factory: 'SignInGoogle', step: 'sign-in-google', port: 'credential', apiRequest: 'POST /api/auth/google', inputs: ['credential', 'csrf'], isAction: (r, n) => r.kind === 'action' && (n === 1 || /(?:google|sign[-_ ]?in)/i.test(`${r.selector} ${r.label} ${r.prop}`)) },
	{ name: 'HubChiefOfStaff', re: /(?:^|\/)HubChiefOfStaff(?:\.svelte)?$/, component: 'packages/reports/src/built/components/HubChiefOfStaff.svelte', prop: 'sendChiefMessage', factory: 'SendChiefMessage', step: 'send-chief-message', port: 'text', apiRequest: 'POST /api/hub-home/chat', inputs: ['id', 'text'], isAction: (r) => r.kind === 'action' && /(?:^|\.)send(?=$|[.\s#:[])/i.test(r.selector) },
	{ name: 'ChiefOfStaffWidget', re: /(?:^|\/)ChiefOfStaffWidget(?:\.svelte)?$/, component: 'packages/reports/src/built/components/ChiefOfStaffWidget.svelte', prop: 'sendChiefMessage', factory: 'SendChiefMessage', step: 'send-chief-message', port: 'text', apiRequest: 'POST /api/hub-home/chat', inputs: ['id', 'text'], isAction: (r) => r.kind === 'action' && /(?:^|\.)(?:cos-)?send/i.test(r.selector) },
	{ name: 'HubFeedback', re: /(?:^|\/)HubFeedback(?:\.svelte)?$/, component: 'packages/reports/src/built/components/HubFeedback.svelte', prop: 'submitFeedback', factory: 'SubmitFeedback', step: 'submit-feedback', port: 'screenshot', apiRequest: 'POST /api/feedback', inputs: ['screenshot', 'note', 'path'], isAction: (r) => r.kind === 'action' && /(?:^|\.)primary(?=$|[.\s#:[])/i.test(r.selector) },
	{ name: 'FeedbackWidget', re: /(?:^|\/)FeedbackWidget(?:\.svelte)?$/, component: 'packages/reports/src/built/components/FeedbackWidget.svelte', prop: 'submitFeedback', factory: 'SubmitFeedback', step: 'submit-feedback', port: 'screenshot', apiRequest: 'POST /api/feedback', inputs: ['screenshot', 'note', 'path'], isAction: (r) => r.kind === 'action' && /(?:^|\.)(?:primary|btn-send)(?=$|[.\s#:[])/i.test(r.selector) },
	{ name: 'TasksBoard', re: /(?:^|\/)TasksBoard(?:\.svelte)?$/, component: 'packages/reports/src/built/components/TasksBoard.svelte', prop: 'submitAnswer', factory: 'SubmitAnswer', step: 'submit-answer', port: 'choice', apiRequest: 'POST /api/hub-home/chat', inputs: ['ask', 'choice', 'answerId'], isAction: (r) => r.kind === 'action' && /(?:^|\.)tb-opt(?=$|[.\s#:[])/i.test(r.selector) }
];

const hubSpecFor = (target: string) => HUB_SPECS.find((s) => s.re.test(target.trim()));
const isPageHeadingTarget = (target: string) => /(?:^|\/)PageHeading(?:\.svelte)?$/.test(target.trim());
export const isHubComponentTarget = (target: string): boolean => Boolean(hubSpecFor(target)) || isPageHeadingTarget(target) || isDraftReplyCardTarget(target) || isDraftEditorTarget(target);
export function hubComponentPath(root: string, target: string): string | undefined {
	if (isPageHeadingTarget(target)) return PAGE_HEADING_BUILT;
	if (isDraftReplyCardTarget(target)) return 'packages/reports/src/built/components/DraftReplyCard.svelte';
	if (isDraftEditorTarget(target)) return 'packages/reports/src/built/components/DraftEditor.svelte';
	const spec = hubSpecFor(target);
	if (!spec) return undefined;
	const found = rebindComponentPath(root, `src/components/${spec.name}.svelte`, false);
	return found?.startsWith('packages/reports/src/built/components/') ? found : spec.component;
}
function correctShellRow<T extends PlanRow>(row: T): T {
	if (row.kind === 'route') return row;
	if (row.kind === 'action' && /#scope-(work|personal)/.test(row.selector)) {
		return { ...row, factory: 'SetScope', step: 'set-scope', port: 'scope', apiRequest: 'POST /api/hub-personal' };
	}
	if (row.kind === 'field' && row.selector.includes('.avatar')) {
		return { ...row, factory: 'ReadSession', step: 'read-session', port: 'request', apiRequest: 'GET /api/auth/status' };
	}
	if (/#(?:scope-work|scope-personal|account-btn|chief-btn|nav-more)|^div[.]scope$/.test(row.selector)) {
		return { ...row, factory: 'ui-local', step: row.prop, port: row.prop, apiRequest: 'local only' };
	}
	return row;
}
function ensureRows<T extends PlanRow>(mapped: T[], defaults: readonly PlanRow[]): T[] {
	for (const row of defaults) {
		if (!mapped.some((r) => r.prop === row.prop)) mapped.push(row as T);
	}
	return mapped;
}

function correctFeedbackBindings<T extends PlanRow>(spec: HubSpec, comp: string, rows: readonly T[]): T[] {
	const mapped = rows
		.filter((row) => !(row.kind === 'field' && row.selector === 'textarea#feedback-note'))
		.map((row) => {
			if (spec.isAction(row, rows.length)) {
				return { ...row, component: comp, prop: spec.prop, factory: spec.factory, step: spec.step, port: spec.port, apiRequest: spec.apiRequest };
			}
			if (row.kind === 'action' && row.selector === 'button.trigger') {
				return { ...row, component: comp, label: 'Capture page', prop: 'capturePage', factory: 'ui-local', step: 'capture-page', port: 'capturePage', apiRequest: 'local only' };
			}
			return { ...row, component: comp, factory: 'ui-local', apiRequest: 'local only' };
		}) as T[];
	return ensureRows(mapped, [
		{ kind: 'field', selector: 'main', label: 'Sample mode', component: comp, prop: 'sampleMode', factory: 'ui-local', step: 'sample-mode', port: 'sampleMode', apiRequest: 'local only' },
		{ kind: 'field', selector: 'main .shot-bar, main', label: 'Current path', component: comp, prop: 'path', factory: 'ui-local', step: 'path', port: 'path', apiRequest: 'local only' },
		{ kind: 'action', selector: 'button.trigger', label: 'Capture page', component: comp, prop: 'capturePage', factory: 'ui-local', step: 'capture-page', port: 'capturePage', apiRequest: 'local only' },
		{ kind: 'action', selector: '.shot', label: 'Crop screenshot', component: comp, prop: 'cropScreenshot', factory: 'ui-local', step: 'crop-screenshot', port: 'cropScreenshot', apiRequest: 'local only' }
	]);
}

function mapChiefFieldRow<T extends PlanRow>(comp: string, row: T): T | undefined {
	if (row.prop === 'messages' || row.selector.includes('cos-messages')) return { ...row, kind: 'field', selector: 'div.cos-messages', component: comp, prop: 'messages', factory: 'ReadChiefMessages', step: 'read-chief-messages', port: 'messages', apiRequest: 'GET /api/chief/messages' };
	if (row.prop === 'session' || row.selector.includes('cos-widget-header')) return { ...row, kind: 'field', selector: 'header.cos-widget-header', component: comp, prop: 'session', factory: 'ReadSession', step: 'read-session', port: 'request', apiRequest: 'GET /api/auth/status' };
	if (row.prop === 'computers' || row.selector.includes('cos-widget-status')) return { ...row, kind: 'field', selector: 'span.cos-widget-status', component: comp, prop: 'computers', factory: 'ReadComputers', step: 'read-computers', port: 'computers', apiRequest: 'GET /api/remote/hosts' };
	return undefined;
}

function mapChiefRow<T extends PlanRow>(spec: HubSpec, comp: string, row: T, total: number): T {
	if (spec.isAction(row, total)) return { ...row, component: comp, prop: spec.prop, factory: spec.factory, step: spec.step, port: spec.port, apiRequest: spec.apiRequest };
	if (row.selector.includes('cos-close-btn')) return { ...row, kind: 'action', component: comp, prop: 'close', factory: 'ui-local', step: 'close', port: 'close', apiRequest: 'local only' };
	if (row.selector.includes('cos-composer-input')) {
		const prop = row.kind === 'action' ? 'onDraftChange' : 'draft';
		return { ...row, component: comp, prop, factory: 'ui-local', step: prop, port: prop, apiRequest: 'local only' };
	}
	return mapChiefFieldRow(comp, row) ?? { ...row, component: comp, factory: 'ui-local', apiRequest: 'local only' };
}

function correctChiefBindings<T extends PlanRow>(spec: HubSpec, comp: string, rows: readonly T[]): T[] {
	const mapped = rows.map((row) => mapChiefRow(spec, comp, row, rows.length));
	return ensureRows(mapped, [
		{ kind: 'field', selector: 'div.cos-messages', label: 'Chief of Staff messages', component: comp, prop: 'messages', factory: 'ReadChiefMessages', step: 'read-chief-messages', port: 'messages', apiRequest: 'GET /api/chief/messages' },
		{ kind: 'field', selector: 'header.cos-widget-header', label: 'Owner session', component: comp, prop: 'session', factory: 'ReadSession', step: 'read-session', port: 'request', apiRequest: 'GET /api/auth/status' },
		{ kind: 'field', selector: 'span.cos-widget-status', label: 'Linked Macs', component: comp, prop: 'computers', factory: 'ReadComputers', step: 'read-computers', port: 'computers', apiRequest: 'GET /api/remote/hosts' },
		{ kind: 'action', selector: 'textarea.cos-composer-input', label: 'Edit message draft', component: comp, prop: 'onDraftChange', factory: 'ui-local', step: 'onDraftChange', port: 'onDraftChange', apiRequest: 'local only' },
		{ kind: 'field', selector: 'textarea.cos-composer-input', label: 'Message draft', component: comp, prop: 'draft', factory: 'ui-local', step: 'draft', port: 'draft', apiRequest: 'local only' },
		{ kind: 'field', selector: 'section.cos-widget, aside.cos-widget, div.cos-widget', label: 'Sample mode flag', component: comp, prop: 'sampleMode', factory: 'ui-local', step: 'sampleMode', port: 'sampleMode', apiRequest: 'local only' },
		{ kind: 'field', selector: 'div.cos-status-banner[data-status="loading"]', label: 'Conversation loading flag', component: comp, prop: 'loading', factory: 'ui-local', step: 'loading', port: 'loading', apiRequest: 'local only' },
		{ kind: 'field', selector: 'div.cos-status-banner[data-status="error"]', label: 'Conversation load error', component: comp, prop: 'loadError', factory: 'ui-local', step: 'loadError', port: 'loadError', apiRequest: 'local only' },
		{ kind: 'action', selector: 'button.cos-retry-btn', label: 'Retry loading chat', component: comp, prop: 'onRetry', factory: 'ui-local', step: 'onRetry', port: 'onRetry', apiRequest: 'local only' }
	]);
}

function correctPageHeadingBindings<T extends PlanRow>(rows: readonly T[]): T[] {
	const mapped = rows.map((row) => ({ ...row, component: PAGE_HEADING_BUILT, factory: 'ui-local', step: row.prop, port: row.prop, apiRequest: 'local only' })) as T[];
	if (!mapped.some((r) => r.selector === 'h1#ny-title' || r.prop === 'title')) {
		mapped.unshift({ kind: 'field', selector: 'h1#ny-title', label: 'title', component: PAGE_HEADING_BUILT, prop: 'title', factory: 'ui-local', step: 'title', port: 'title', apiRequest: 'local only' } as T);
	}
	return mapped;
}

function correctGenericHubBindings<T extends PlanRow>(spec: HubSpec, comp: string, rows: readonly T[]): T[] {
	const actionCount = rows.filter((r) => r.kind === 'action').length;
	return rows.map((row) => {
		const nextComp = spec.re.test(row.component) ? comp : row.component;
		if (spec.isAction(row, actionCount)) {
			return { ...row, component: comp, prop: spec.prop, factory: spec.factory, step: spec.step, port: spec.port, apiRequest: spec.apiRequest };
		}
		if (spec.name !== 'HubSignIn') return { ...row, component: nextComp, factory: 'ui-local', apiRequest: 'local only' };
		return nextComp === row.component ? row : { ...row, component: nextComp };
	});
}

export function correctHubComponentBindings<T extends PlanRow>(root: string, target: string, rows: readonly T[]): T[] {
	if (isPageHeadingTarget(target)) return correctPageHeadingBindings(rows);
	if (isDraftReplyCardTarget(target)) return draftReplyCardDefaultBindings() as unknown as T[];
	if (isDraftEditorTarget(target)) return draftEditorDefaultBindings() as unknown as T[];
	if (target === 'HubPagesShell') return rows.map(correctShellRow);
	const spec = hubSpecFor(target);
	if (!spec) return [...rows];
	const comp = hubComponentPath(root, target) ?? spec.component;
	if (spec.name === 'FeedbackWidget') return correctFeedbackBindings(spec, comp, rows);
	if (spec.name === 'ChiefOfStaffWidget') return correctChiefBindings(spec, comp, rows);
	if (spec.name === 'TasksBoard') return tasksBoardDefaultBindings(comp) as unknown as T[];
	return correctGenericHubBindings(spec, comp, rows);
}

export function rebindHubComponentStates<T extends z.infer<typeof stateSchema>>(root: string, target: string, states: T[]): T[] {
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
		const stepDef = def.steps?.find((s) => s.id === spec.step);
		const inputs = Array.isArray(stepDef?.inputs) ? (stepDef.inputs as unknown[]) : [];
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

function mergeAuthEndpoints(catalogue: PlanCatalogue, auth: NonNullable<PlanCatalogue>): PlanCatalogue {
	if (!catalogue) return auth;
	const existing = new Set(catalogue.endpoints.map((e) => `${e.method} ${e.path}`));
	const extra = auth.endpoints.filter((e) => !existing.has(`${e.method} ${e.path}`));
	return extra.length ? { ...catalogue, endpoints: [...catalogue.endpoints, ...extra] } : catalogue;
}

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
		return mergeAuthEndpoints(catalogue, auth);
	} catch (cause) {
		issues.push('HubSignIn BrowserAuth client unresolved: ' + (cause instanceof Error ? cause.message : String(cause)));
		return catalogue;
	}
}

function verifyChiefApi(catalogue: NonNullable<PlanCatalogue>, issues: string[]): void {
	const ep = catalogue.endpoints.find((e) => e.method === 'POST' && e.path === '/api/hub-home/chat');
	if (!ep || !hasReqStrings(ep.request?.fields ?? [], ['id', 'text'])) {
		issues.push('HubChiefOfStaff POST /api/hub-home/chat must type required id and text strings');
	}
}

export function verifyHubComponentApi(root: string, target: string, catalogue: PlanCatalogue, issues: string[]): PlanCatalogue {
	if (target === 'HubPagesShell') return verifyHubSignInAuth(root, catalogue, issues);
	const spec = hubSpecFor(target);
	if (!spec) return catalogue;
	const stepOk = checkHubStepInputs(root, spec, issues);
	if (spec.name === 'HubSignIn') return verifyHubSignInAuth(root, catalogue, issues);
	if (!catalogue) return catalogue;
	if (spec.name === 'HubChiefOfStaff' || spec.name === 'ChiefOfStaffWidget') { verifyChiefApi(catalogue, issues); return catalogue; }
	if (spec.name === 'TasksBoard') return catalogue;
	if (!stepOk || catalogue.endpoints.some((e) => e.method === 'POST' && e.path === '/api/feedback')) return catalogue;
	issues.push('Missing typed feedback client POST /api/feedback');
	return catalogue;
}
