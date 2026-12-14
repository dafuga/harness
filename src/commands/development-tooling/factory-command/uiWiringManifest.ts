// @harness-uid u_kw7hf3onif
import {existsSync} from 'node:fs';
import {join} from 'node:path';
import { compositionSpecFor } from './uiWiringComposition';
import { gallerySpecFor } from './uiWiringGallery';
import { collectionSpecFor, correctCollectionBindings } from './uiWiringCollections';
import { correctNeedsBindings, isNeedsAnswerTarget } from './uiWiringNeedsCommand';
import { needsAnswerCanonicalReach } from './uiWiringNeedsStates';
import { feedbackWidgetStates, isFeedbackWidgetTarget } from './uiWiringFeedbackStates';
import { z } from 'zod';
import { canonicalSelectorId, isDestructiveStepMatch, isMetaFactory } from './uiWiringGuard';
import { resolveStepApiRequest } from './uiWiringApi';
import { discoverCatalog } from './uiWiringDiscovery';
import { normalizePlainRoute, previewRoutes, rebindComponentPath } from './uiWiringInventory';
import { proposeUiWiring } from './uiWiringPropose';
import {
	correctHubComponentBindings,
	hubComponentPath,
	isHubComponentTarget,
	proposal,
	stateReach,
	rebindHubComponentStates,
	uiStates
} from './uiWiringPlan';
import { normalizeRepeatedSelector } from './uiWiringRepeated';
export { hydrateManifestObject, wrapManifestDeps } from './uiWiringManifestHydrate';

const record = z.record(z.string(), z.unknown());
const svelteRe = /^(?:packages\/[\w-]+\/)?src\/(?:[\w-]+\/)*[A-Za-z]\w*\.svelte$/;
const identRe = /^[A-Za-z_$][\w$]{0,79}$/;
const forbidden = new Set(['constructor', 'prototype', '__proto__']);
const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
const clip = (v: unknown, max = 240) => str(v).slice(0, max).trim();
const isAllowedKind = (kind: unknown): kind is 'action' | 'field' | 'route' =>
	kind === 'action' || kind === 'field' || kind === 'route';

function isSafeBindingTarget(
	kind: 'action' | 'field' | 'route',
	parts: { selector: string; label: string; prop: string; factory: string; step: string; port: string },
	target: string
): boolean {
	if (kind !== 'route' && isMetaFactory(parts.factory, target)) return false;
	return !(
		kind === 'action' &&
		isDestructiveStepMatch(`${parts.label} ${parts.selector} ${parts.prop}`, `${parts.step} ${parts.port}`)
	);
}
function optionalMeta(b: Record<string, unknown>) {
	const route = clip(b.route),
		apiRequest = clip(b.apiRequest);
	return { ...(route ? { route } : {}), ...(apiRequest ? { apiRequest } : {}) };
}
function extractBindingParts(b: Record<string, unknown>) {
	const vals = ['selector', 'label', 'factory', 'step', 'port'].map((k) => clip(b[k]));
	if (vals.some((v) => !v || v.toLowerCase() === 'unresolved')) return undefined;
	const rawComponent = str(b.component),
		prop = str(b.prop);
	if (!svelteRe.test(rawComponent) || !identRe.test(prop) || forbidden.has(prop)) return undefined;
	const [selector, label, factory, step, port] = vals;
	return { selector, label, factory, step, port, rawComponent, prop };
}
function rebindTargetComponent(root: string, target: string, rawComponent: string, allowUninstalled: boolean) {
	if (isHubComponentTarget(target) && isHubComponentTarget(rawComponent)) return hubComponentPath(root, target);
	return rebindComponentPath(root, rawComponent, allowUninstalled);
}
function normalizeRouteBinding(
	b: Record<string, unknown>,
	base: { selector: string; label: string; component: string; prop: string; step: string },
	mounted: Set<string> | undefined
) {
	const route = normalizePlainRoute(clip(b.route) || base.step);
	if (!route || (mounted && !mounted.has(route.split('?')[0]))) return undefined;
	const apiRequest = clip(b.apiRequest);
	return {
		kind: 'route' as const,
		selector: base.selector,
		label: base.label,
		component: base.component,
		prop: base.prop,
		factory: 'route',
		step: route,
		port: 'navigate',
		route,
		...(apiRequest ? { apiRequest } : {})
	};
}
function normalizeBinding(raw: unknown, target: string, root: string, mounted: Set<string> | undefined) {
	const b = record.safeParse(raw).data;
	if (!b || !isAllowedKind(b.kind)) return undefined;
	const parts = extractBindingParts(b);
	if (!parts) return undefined;
	const component = rebindTargetComponent(root, target, parts.rawComponent, false);
	if (!component || !isSafeBindingTarget(b.kind, parts, target)) return undefined;
	const { selector, label, prop: rawProp, factory, step, port } = parts;
	const prop =
		/^(?:Hub)?TaskDetail(?:Page)?$/i.test(target) && rawProp === 'taskTitle' ? 'title' : rawProp;
	if (b.kind === 'route') return normalizeRouteBinding(b, { selector, label, component, prop, step }, mounted);
	return { kind: b.kind, selector, label, component, prop, factory, step, port, ...optionalMeta(b) };
}
function normalizeState(raw: unknown, root: string, target: string) {
	const s = record.safeParse(raw).data;
	const name = s ? clip(s.name) : '';
	if (!s || !name) return undefined;
	const when = clip(s.when),
		shows = clip(s.shows);
	if (when && shows) {
		const isVaultHistory = /^(?:Hub)?Vault(?:Page)?$/i.test(target) && stateKey(name) === 'history';
		const canonicalReach = isNeedsAnswerTarget(target)
			? needsAnswerCanonicalReach(name)
			: isVaultHistory
				? { clicks: [{ selector: 'button#pg-history' }] }
				: undefined;
		const parsedReach = stateReach.safeParse(s.reach);
		const reach = canonicalReach ?? (parsedReach.success ? parsedReach.data : undefined);
		const props = record.safeParse(s.fixtureProps).data;
		if (!props) return { name, when, shows, ...(reach ? { reach } : {}) };
		const fixtureProps = Object.fromEntries(
			Object.entries(props).map(([key, value]) => [
				svelteRe.test(key) ? (rebindTargetComponent(root, target, key, false) ?? key) : key,
				value
			])
		);
		if (isNeedsAnswerTarget(target)) {
			const pageEntry = Object.entries(fixtureProps).find(([k]) => k.endsWith('/HubNeedsYouAnswerPage.svelte'));
			const formEntry = Object.entries(fixtureProps).find(([k]) => k.endsWith('/AskAnswerForm.svelte'));
			const pageObj = record.safeParse(pageEntry?.[1]).data;
			const formObj = record.safeParse(formEntry?.[1]).data;
			const askObj = record.safeParse(pageObj?.ask).data;
			if (askObj && Array.isArray(askObj.options) && !askObj.options.length && Array.isArray(formObj?.options) && formObj.options.length) {
				askObj.options = formObj.options;
			}
		}
		if (/^ChiefOfStaffWidget$/i.test(target)) {
			const widgetEntry = Object.entries(fixtureProps).find(([k]) => k.endsWith('/ChiefOfStaffWidget.svelte'));
			const widgetObj = record.safeParse(widgetEntry?.[1]).data;
			if (widgetObj && typeof widgetObj.draft === 'string' && widgetObj.draft.trim().length > 0) {
				widgetObj.draft = '';
			}
		}
		return { name, when, shows, fixtureProps, ...(reach ? { reach } : {}) };
	}
	const notApplicable = clip(s.notApplicable);
	return notApplicable ? { name, notApplicable } : undefined;
}
const stateKey = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '');

function mergeStates(root: string, target: string, raw: unknown, fallback: ReturnType<typeof proposeUiWiring>['states']) {
	if (isFeedbackWidgetTarget(target)) return feedbackWidgetStates();
	const rawStates = Array.isArray(raw)
		? raw.map((item) => normalizeState(item, root, target)).filter((s) => s !== undefined)
		: [];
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
	if (/^ChiefOfStaffWidget$/i.test(target)) {
		const pop = states.find((s) => stateKey(s.name) === 'populated' && 'fixtureProps' in s && s.fixtureProps);
		const fp = pop && 'fixtureProps' in pop ? pop.fixtureProps : undefined;
		if (fp) {
			const extra = [
				{ name: 'typing', when: 'user types a draft message in the empty composer', shows: 'draft text visible in composer and Send button enabled, 0 send calls', fixtureProps: fp, reach: { clicks: [{ selector: 'textarea.cos-composer-input', fill: 'Check the release status' }], expectDisabledBefore: ['button.cos-send-btn'], action: { prop: 'sendChiefMessage', outcome: 'resolves' as const }, expectedActionCalls: 0, expectValuesAfter: [{ selector: 'textarea.cos-composer-input', value: 'Check the release status' }] } },
				{ name: 'sending', when: 'user types a draft and clicks Send while request is pending', shows: 'Send button disabled while sending, at most 1 send call even on double click', fixtureProps: fp, reach: { clicks: [{ selector: 'textarea.cos-composer-input', fill: 'Check the release status' }, { selector: 'button.cos-send-btn', doubleClick: true }], expectDisabledBefore: ['button.cos-send-btn'], action: { prop: 'sendChiefMessage', outcome: 'pending' as const }, expectedActionCalls: 1 } },
				{ name: 'sent', when: 'user types a draft, clicks Send, and SendChiefMessage resolves', shows: 'message sent, composer cleared, 1 send call', fixtureProps: fp, reach: { clicks: [{ selector: 'textarea.cos-composer-input', fill: 'Check the release status' }, { selector: 'button.cos-send-btn' }], expectDisabledBefore: ['button.cos-send-btn'], action: { prop: 'sendChiefMessage', outcome: 'resolves' as const, resolveValue: { id: 'msg-stub-1', status: 'queued' } }, expectedActionCalls: 1 } },
				{ name: 'failed', when: 'user types a draft, clicks Send, and SendChiefMessage rejects', shows: 'error text visible, draft text kept for retry, 1 send call', fixtureProps: fp, reach: { clicks: [{ selector: 'textarea.cos-composer-input', fill: 'Keep this draft on failure' }, { selector: 'button.cos-send-btn' }], expectDisabledBefore: ['button.cos-send-btn'], action: { prop: 'sendChiefMessage', outcome: 'rejects' as const, rejectMessage: 'Network unavailable' }, expectedActionCalls: 1, expectValuesAfter: [{ selector: 'textarea.cos-composer-input', value: 'Keep this draft on failure' }] } }
			];
			for (const st of extra) {
				if (!seen.has(stateKey(st.name))) {
					seen.add(stateKey(st.name));
					states.push(st);
				}
			}
		}
	}
	return rebindHubComponentStates(root, target, states);
}
function elementKey(b: { kind: string; selector: string }, preserveIndexedFields = false): string {
	const keepIndexed =
		(b.kind === 'route' || (preserveIndexedFields && b.kind === 'field')) &&
		/:nth-(?:of-type|child)\(\d+\)/.test(b.selector);
	const normalized = keepIndexed ? b.selector.trim() : normalizeRepeatedSelector(b.selector);
	const id = canonicalSelectorId(normalized);
	const group = b.kind === 'field' ? 'field' : 'interactive';
	return id ? `${group} ${id}` : `${b.kind} ${normalized}`;
}
function rebindFallback<T extends { kind: string; component: string; step: string; route?: string }>(
	root: string,
	target: string,
	b: T
): T | undefined {
	const component = rebindTargetComponent(root, target, b.component, true);
	if (!component) return undefined;
	if (b.kind !== 'route') return { ...b, component };
	const route = normalizePlainRoute(b.route ?? b.step) ?? b.step;
	return { ...b, component, step: route, route };
}

export function mergeInferredProposal(root: string, input: Record<string, unknown>, raw: unknown) {
	const target = str(input['validated target name']) || str(input['target name']) || str(input.name);
	const fallback = proposeUiWiring(root, input);
	const fallbackBindings = correctHubComponentBindings(
		root,
		target,
		fallback.bindings
			.filter((b) => b.factory !== 'unresolved')
			.map((b) => rebindFallback(root, target, b))
			.filter((b) => b !== undefined)
	);
	const rec = record.safeParse(raw).data ?? {};
	const fallbackRoutes = fallbackBindings.filter((b) => b.kind === 'route');
	const fallbackOther = fallbackBindings.filter((b) => b.kind !== 'route');
	const containers = fallbackOther
		.filter((b) => b.kind === 'field' && !normalizeRepeatedSelector(b.selector).includes(':nth'))
		.map((b) => b.selector);
	const catalog = discoverCatalog(root, input),
		mounted = previewRoutes(root);
	const rawBindings = Array.isArray(rec.bindings)
		? rec.bindings
				.map((b) => normalizeBinding(b, target, root, mounted))
				.filter(
					(b): b is NonNullable<typeof b> =>
						Boolean(b) &&
						(b!.kind !== 'field' ||
							!containers.some((c) => {
								const norm = normalizeRepeatedSelector(b!.selector);
								return norm.startsWith(c + ' ') || norm.startsWith(c + '>');
							}))
				)
				.map((b) => ({
					...b,
					apiRequest:
						!b.apiRequest || (b.apiRequest === 'local only' && b.kind === 'field' && b.factory !== 'ui-local' && b.factory !== 'route')
							? resolveStepApiRequest(b, catalog)
							: b.apiRequest
				}))
		: [];
	const usedKeys = new Set<string>(),
		usedProps = new Set<string>(),
		bindings = [];
	const preserveIndexedFields = !collectionSpecFor(target);
	for (const b of [...fallbackRoutes, ...rawBindings, ...fallbackOther]) {
		const elKey = elementKey(b, preserveIndexedFields),
			propKey = `${b.component} ${b.prop}`;
		if (usedKeys.has(elKey) || usedProps.has(propKey)) continue;
		usedKeys.add(elKey);
		usedProps.add(propKey);
		bindings.push(b);
	}
	const corrected = correctHubComponentBindings(root, target, correctNeedsBindings(target, bindings));
	const states = mergeStates(root, target, rec.states, fallback.states);
	const normalized = pinCatalog(root,target,corrected,{states,emptyProposal:Array.isArray(rec.bindings) && !rec.bindings.length});
	const candidate = { bindings: normalized, states };
	return proposal.safeParse(candidate).success ? candidate : { ...fallback, bindings: fallbackBindings };
}

type CatalogPin = { prop: string; selector: string; factory: string; step: string; port: string; apiRequest: string };
function catalogPinFor(name: string, target: string): CatalogPin {
	if (name === 'PageHeading') return { prop: 'title', selector: 'main h1, h1#ny-title, h1', factory: 'ui-local', step: 'title', port: 'title', apiRequest: 'local only' };
	if (name === 'TaskCard') return { prop: 'task', selector: 'main .ny-grid', factory: 'ReadTasks', step: 'read-tasks', port: 'tasks', apiRequest: 'GET /api/tasks' };
	if (name === 'PlanCard') return { prop: 'plan', selector: 'main .ny-grid', factory: 'ReadPlans', step: 'read-plans', port: 'plans', apiRequest: 'GET /api/plans' };
	if (name === 'ProjectCard') return { prop: 'project', selector: 'section.projects-grid, main .ny-grid', factory: 'ListProjects', step: 'list-projects', port: 'projects', apiRequest: 'GET /api/projects' };
	if (name === 'AgentCard') return { prop: 'agent', selector: 'main .ny-grid', factory: 'ReadAgents', step: 'read-agents', port: 'agents', apiRequest: 'GET /api/agents' };
	if (name === 'ScheduledCard') return { prop: 'run', selector: 'main .ny-grid', factory: 'ReadScheduled', step: 'read-scheduled', port: 'runs', apiRequest: 'GET /api/scheduled' };
	if (name === 'VaultRequestCard') return { prop: 'request', selector: 'main .ny-grid', factory: 'ReadRequests', step: 'read-requests', port: 'requests', apiRequest: 'GET /api/vault/requests' };
	if (name === 'ReminderCard') return { prop: 'reminder', selector: 'section.card .reminder-row, section.card, main .ny-grid', factory: 'ReadReminders', step: 'read-reminders', port: 'liveReminders', apiRequest: 'GET /api/reminders' };
	if (name === 'ExplorerCaptureGallery') {
		const kind = /ComponentDetail$/i.test(target) ? 'components' : 'pages';
		return { prop: 'items', selector: 'section[aria-labelledby="screenshots-heading"], section.capture-gallery', factory: 'ReadPartDetail', step: 'read-part-detail', port: 'part', apiRequest: `GET /api/projects/:projectId/parts/${kind}/:partId` };
	}
	return { prop: 'title', selector: 'main .ny-grid', factory: 'ui-local', step: 'title', port: 'title', apiRequest: 'local only' };
}
function pinCatalog(root:string,target:string,corrected: ReturnType<typeof correctNeedsBindings>, {states,emptyProposal}:{states:ReturnType<typeof mergeStates>;emptyProposal:boolean}){
	const compSpec = compositionSpecFor(target);
	const galSpec = gallerySpecFor(target);
	const combinedRequired = [...(compSpec?.required ?? []), ...(galSpec?.required ?? [])];
	const catalogSpec = combinedRequired.length ? { page: compSpec?.page ?? galSpec!.page, required: combinedRequired } : undefined;
	const hasBuiltTree = existsSync(join(root, 'packages/reports/src/built'));
	const spec = catalogSpec?.required.every(p => p.component.startsWith('packages/reports/src/built/components/') ? hasBuiltTree : existsSync(join(root,p.component))) ? catalogSpec : undefined;
	const active = spec && !spec.page.startsWith('HubNeedsYou');
	const normalized = (active ? correctCollectionBindings(target,corrected) : corrected).filter(
		row => !(active && /\/(?:SectionHeading|CardFrame)\.svelte$/.test(row.component))
	);
	if (!active) return normalized;
	const resolved = spec.required.map(p => ({ name: p.name, component: p.component, pin: catalogPinFor(p.name, target) }));
	const byComp = new Map(resolved.map(r => [r.component, r]));
	for (let i = 0; i < normalized.length; i++) {
		const row = normalized[i];
		if (row.component.endsWith('/PageHeading.svelte') && row.prop === 'title' && /#account-btn|\.avatar|h2\.section-heading__title/i.test(row.selector))
			normalized[i] = { ...row, selector: 'main h1, h1#ny-title, h1' };
		const entry = byComp.get(normalized[i].component);
		if (entry && normalized[i].kind === 'field') {
			const { pin, component } = entry;
			const needsFix = pin.factory === 'ui-local' ? normalized[i].factory !== 'ui-local' : normalized[i].factory === 'ui-local' || normalized[i].port !== pin.port;
			if (needsFix) normalized[i] = { ...normalized[i], component, factory: pin.factory, step: pin.step, port: pin.port, apiRequest: pin.apiRequest };
		}
	}
	for (const entry of resolved) {
		if (normalized.some(row => row.kind === 'field' && row.component === entry.component)) continue;
		if (emptyProposal && !states.some((s) => 'fixtureProps' in s && (s.fixtureProps as Record<string, unknown> | undefined)?.[entry.component])) continue;
		normalized.push({kind:'field',component:entry.component,label:entry.name,...entry.pin});
	}
	return normalized;
}
