import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { correctCollectionBindings } from './uiWiringCollections';
import { compositionSpecFor } from './uiWiringComposition';
import { feedbackWidgetStates, isFeedbackWidgetTarget } from './uiWiringFeedbackStates';
import { gallerySpecFor } from './uiWiringGallery';
import { rebindComponentPath } from './uiWiringInventory';
import { type correctNeedsBindings, isNeedsAnswerTarget } from './uiWiringNeedsCommand';
import { needsAnswerCanonicalReach } from './uiWiringNeedsStates';
import {
	hubComponentPath,
	isHubComponentTarget,
	rebindHubComponentStates,
	stateReach,
	uiStates
} from './uiWiringPlan';
import type { proposeUiWiring } from './uiWiringPropose';

const record = z.record(z.string(), z.unknown());
const svelteRe = /^(?:packages\/[\w-]+\/)?src\/(?:[\w-]+\/)*[A-Za-z]\w*\.svelte$/;
const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
const clip = (v: unknown, max = 240) => str(v).slice(0, max).trim();
const stateKey = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, '');

export function rebindTargetComponent(root: string, target: string, rawComponent: string, allowUninstalled: boolean) {
	if (isHubComponentTarget(target) && isHubComponentTarget(rawComponent)) return hubComponentPath(root, target);
	return rebindComponentPath(root, rawComponent, allowUninstalled);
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

export function mergeManifestStates(
	root: string,
	target: string,
	raw: unknown,
	fallback: ReturnType<typeof proposeUiWiring>['states']
) {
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
		const fp = (pop && 'fixtureProps' in pop ? pop.fixtureProps : undefined) as Record<string, Record<string, unknown>> | undefined;
		const cosKey = fp ? Object.keys(fp).find((k) => k.endsWith('/ChiefOfStaffWidget.svelte')) : undefined;
		if (fp && cosKey) {
			const baseProps = { ...(fp[cosKey] ?? {}), draft: '', sampleMode: false, loading: false, loadError: null };
			const withProps = (over: Record<string, unknown>) => ({ ...fp, [cosKey]: { ...baseProps, ...over } });
			for (let i = 0; i < states.length; i += 1) {
				const st = states[i];
				if (stateKey(st.name) === 'error') {
					states[i] = {
						name: 'error',
						when: 'loadError prop carries a conversation load failure message',
						shows: 'Visible error notice ("Could not load chat right now. Try again in a moment.") with "Try again" button (button.cos-retry-btn, 44px on phone) calling onRetry once',
						fixtureProps: withProps({ computers: [], messages: [], loadError: 'Could not load chat right now. Try again in a moment.' }),
						reach: { clicks: [{ selector: 'button.cos-retry-btn' }], action: { prop: 'onRetry', outcome: 'resolves' as const, expectedCalls: 1 }, expectedActionCalls: 1 }
					};
					continue;
				}
				if ('fixtureProps' in st && st.fixtureProps) {
					const stFp = st.fixtureProps as Record<string, Record<string, unknown>>;
					if (stFp[cosKey]) {
						st.fixtureProps = { ...stFp, [cosKey]: { sampleMode: false, loading: false, loadError: null, ...stFp[cosKey] } };
					}
				}
			}
			const extra = [
				{ name: 'typing', when: 'user types a draft message in the empty composer', shows: 'draft text visible in composer and Send button enabled, 0 send calls', fixtureProps: withProps({}), reach: { clicks: [{ selector: 'textarea.cos-composer-input', fill: 'Check the release status' }], expectDisabledBefore: ['button.cos-send-btn'], action: { prop: 'sendChiefMessage', outcome: 'resolves' as const }, expectedActionCalls: 0, expectValuesAfter: [{ selector: 'textarea.cos-composer-input', value: 'Check the release status' }] } },
				{ name: 'sending', when: 'user types a draft and clicks Send while request is pending', shows: 'Send button disabled while sending, at most 1 send call even on double click', fixtureProps: withProps({}), reach: { clicks: [{ selector: 'textarea.cos-composer-input', fill: 'Check the release status' }, { selector: 'button.cos-send-btn', doubleClick: true }], expectDisabledBefore: ['button.cos-send-btn'], action: { prop: 'sendChiefMessage', outcome: 'pending' as const }, expectedActionCalls: 1 } },
				{ name: 'sampleSent', when: 'sampleMode is true, user types a draft and clicks Send', shows: 'Visible banner above composer ("Sample mode: nothing was sent.") without scrolling at 1440/768/390, computer header shows Sample mark, composer cleared, 0 sendChiefMessage calls, never "Message sent to Chief of Staff."', fixtureProps: withProps({ sampleMode: true }), reach: { clicks: [{ selector: 'textarea.cos-composer-input', fill: 'Check the release status' }, { selector: 'button.cos-send-btn' }], expectDisabledBefore: ['button.cos-send-btn'], action: { prop: 'sendChiefMessage', outcome: 'resolves' as const }, expectedActionCalls: 0 } },
				{ name: 'queued', when: 'sampleMode is false and sendChiefMessage returns { status: "queued" } (HTTP 202)', shows: 'Visible banner ("Message queued") above composer, composer cleared, 1 send call, never "Message sent"', fixtureProps: withProps({ sampleMode: false }), reach: { clicks: [{ selector: 'textarea.cos-composer-input', fill: 'Queue this release check' }, { selector: 'button.cos-send-btn' }], expectDisabledBefore: ['button.cos-send-btn'], action: { prop: 'sendChiefMessage', outcome: 'resolves' as const, resolveValue: { id: 'msg-stub-q', status: 'queued' } }, expectedActionCalls: 1 } },
				{ name: 'liveSent', when: 'sampleMode is false, user types a draft, clicks Send, and sendChiefMessage returns { status: "sent" } receipt', shows: 'Visible banner above composer ("Message sent to Chief of Staff.") ONLY after sent receipt, composer cleared, 1 send call', fixtureProps: withProps({ sampleMode: false }), reach: { clicks: [{ selector: 'textarea.cos-composer-input', fill: 'Check the release status' }, { selector: 'button.cos-send-btn' }], expectDisabledBefore: ['button.cos-send-btn'], action: { prop: 'sendChiefMessage', outcome: 'resolves' as const, resolveValue: { id: 'msg-stub-1', status: 'sent' } }, expectedActionCalls: 1 } },
				{ name: 'refused', when: 'sampleMode is false and sendChiefMessage returns { status: "refused" }', shows: 'Visible refused banner above composer with readable reason, draft kept for retry, 1 send call', fixtureProps: withProps({ sampleMode: false }), reach: { clicks: [{ selector: 'textarea.cos-composer-input', fill: 'Keep this draft on refused' }, { selector: 'button.cos-send-btn' }], expectDisabledBefore: ['button.cos-send-btn'], action: { prop: 'sendChiefMessage', outcome: 'resolves' as const, resolveValue: { id: 'msg-stub-r', status: 'refused' } }, expectedActionCalls: 1, expectValuesAfter: [{ selector: 'textarea.cos-composer-input', value: 'Keep this draft on refused' }] } },
				{ name: 'unconfirmed', when: 'sampleMode is false and queued delivery resolves as { status: "unconfirmed" }', shows: 'Visible unconfirmed banner above composer, draft kept for retry, 1 send call', fixtureProps: withProps({ sampleMode: false }), reach: { clicks: [{ selector: 'textarea.cos-composer-input', fill: 'Keep this draft on unconfirmed' }, { selector: 'button.cos-send-btn' }], expectDisabledBefore: ['button.cos-send-btn'], action: { prop: 'sendChiefMessage', outcome: 'resolves' as const, resolveValue: { id: 'msg-stub-u', status: 'unconfirmed' } }, expectedActionCalls: 1, expectValuesAfter: [{ selector: 'textarea.cos-composer-input', value: 'Keep this draft on unconfirmed' }] } },
				{ name: 'sendFailed', when: 'sampleMode is false, user types a draft, clicks Send, and sendChiefMessage rejects', shows: 'Visible error banner above composer without scrolling at 1440/768/390, draft text kept for retry, 1 send call', fixtureProps: withProps({ sampleMode: false }), reach: { clicks: [{ selector: 'textarea.cos-composer-input', fill: 'Keep this draft on failure' }, { selector: 'button.cos-send-btn' }], expectDisabledBefore: ['button.cos-send-btn'], action: { prop: 'sendChiefMessage', outcome: 'rejects' as const, rejectMessage: 'Network unavailable' }, expectedActionCalls: 1, expectValuesAfter: [{ selector: 'textarea.cos-composer-input', value: 'Keep this draft on failure' }] } },
				{ name: 'escapeCloses', when: 'User presses Escape inside the open Chief of Staff chat dialog', shows: 'Pressing Escape closes the dialog (calls close() once) and returns focus to its opener', fixtureProps: withProps({ sampleMode: false }), reach: { clicks: [{ selector: 'textarea.cos-composer-input', press: 'Escape' }], actions: [{ prop: 'close', outcome: 'resolves' as const, expectedCalls: 1 }] } }
			];
			for (const st of extra) {
				if (!seen.has(stateKey(st.name))) {
					seen.add(stateKey(st.name));
					states.push(st);
				}
			}
		}
	}
	if (isNeedsAnswerTarget(target)) {
		const pop = states.find((s) => stateKey(s.name) === 'populated' && 'fixtureProps' in s && s.fixtureProps);
		const fp = (pop && 'fixtureProps' in pop ? pop.fixtureProps : undefined) as Record<string, Record<string, unknown>> | undefined;
		const pageKey = fp ? Object.keys(fp).find((k) => k.endsWith('/HubNeedsYouAnswerPage.svelte')) : undefined;
		if (fp && pageKey) {
			for (let i = 0; i < states.length; i += 1) {
				const st = states[i];
				const k = stateKey(st.name);
				if (k === 'disabled') {
					states[i] = { name: 'disabled', notApplicable: 'Covered by populated (Submit answer disabled before selection) and sending (controls disabled while sending)' };
					continue;
				}
				if (k === 'pendingapproval') {
					states[i] = { name: 'pending approval', notApplicable: 'Covered by confirming (confirm warning shown before sending)' };
					continue;
				}
				if ('fixtureProps' in st && st.fixtureProps) {
					const stFp = st.fixtureProps as Record<string, Record<string, unknown>>;
					if (stFp[pageKey]) {
						st.fixtureProps = { ...stFp, [pageKey]: { sampleMode: false, ...stFp[pageKey] } };
					}
				}
			}
			if (!seen.has(stateKey('sampleSent'))) {
				seen.add(stateKey('sampleSent'));
				states.push({
					name: 'sampleSent',
					when: 'sampleMode is true, user selects an option, clicks Submit answer and confirms',
					shows: 'Visible notice "Sample mode: nothing was sent." plus link back to /needs-you, 0 submitAnswer calls, never "Answer sent"',
					fixtureProps: { ...fp, [pageKey]: { ...(fp[pageKey] ?? {}), sampleMode: true } },
					reach: needsAnswerCanonicalReach('sampleSent') as ReturnType<typeof normalizeState> extends { reach?: infer R } ? R : never
				});
			}
		}
	}
	return rebindHubComponentStates(root, target, states);
}

type CatalogPin = { prop: string; selector: string; factory: string; step: string; port: string; apiRequest: string };
function catalogPinFor(name: string, target: string): CatalogPin {
	if (name === 'PageHeading') return { prop: 'title', selector: 'main h1, h1#ny-title, h1', factory: 'ui-local', step: 'title', port: 'title', apiRequest: 'local only' };
	if (name === 'TaskCard') return { prop: 'task', selector: 'main .ny-grid', factory: 'ReadTasks', step: 'read-tasks', port: 'tasks', apiRequest: 'GET /api/tasks' };
	if (name === 'PlanCard') return { prop: 'plan', selector: 'main .ny-grid', factory: 'ReadPlans', step: 'read-plans', port: 'plans', apiRequest: 'GET /api/plans' };
	if (name === 'ProjectCard') return { prop: 'project', selector: 'section.projects-grid, main .ny-grid', factory: 'ListProjects', step: 'list-projects', port: 'projects', apiRequest: 'GET /api/projects' };
	if (name === 'AgentCard') return { prop: 'agent', selector: 'main .ny-grid', factory: 'ReadAgents', step: 'read-agents', port: 'agents', apiRequest: 'GET /api/agents' };
	if (name === 'ScheduledCalendar') return { prop: 'runs', selector: 'section.cal-board, [data-part="ScheduledCalendar"]', factory: 'ReadScheduled', step: 'read-scheduled', port: 'runs', apiRequest: 'GET /api/scheduled' };
	if (name === 'ScheduledCard') return { prop: 'run', selector: 'section.cal-detail, [data-part="ScheduledCard"]', factory: 'ReadScheduled', step: 'read-scheduled', port: 'runs', apiRequest: 'GET /api/scheduled' };
	if (name === 'VaultRequestCard') return { prop: 'request', selector: 'main .ny-grid', factory: 'ReadRequests', step: 'read-requests', port: 'requests', apiRequest: 'GET /api/vault/requests' };
	if (name === 'ReminderCard') return { prop: 'reminder', selector: 'section.card .reminder-row, section.card, main .ny-grid', factory: 'ReadReminders', step: 'read-reminders', port: 'liveReminders', apiRequest: 'GET /api/reminders' };
	if (name === 'ExplorerCaptureGallery') {
		const kind = /ComponentDetail$/i.test(target) ? 'components' : 'pages';
		return { prop: 'items', selector: 'section[aria-labelledby="screenshots-heading"], section.capture-gallery', factory: 'ReadPartDetail', step: 'read-part-detail', port: 'part', apiRequest: `GET /api/projects/:projectId/parts/${kind}/:partId` };
	}
	return { prop: 'title', selector: 'main .ny-grid', factory: 'ui-local', step: 'title', port: 'title', apiRequest: 'local only' };
}

export function pinManifestCatalog(
	root: string,
	target: string,
	corrected: ReturnType<typeof correctNeedsBindings>,
	{ states, emptyProposal }: { states: ReturnType<typeof mergeManifestStates>; emptyProposal: boolean }
) {
	const compSpec = compositionSpecFor(target);
	const galSpec = gallerySpecFor(target);
	const combinedRequired = [...(compSpec?.required ?? []), ...(galSpec?.required ?? [])];
	const catalogSpec = combinedRequired.length ? { page: compSpec?.page ?? galSpec!.page, required: combinedRequired } : undefined;
	const hasBuiltTree = existsSync(join(root, 'packages/reports/src/built'));
	const spec = catalogSpec?.required.every((p) => p.component.startsWith('packages/reports/src/built/components/') ? hasBuiltTree : existsSync(join(root, p.component))) ? catalogSpec : undefined;
	const active = spec && !spec.page.startsWith('HubNeedsYou');
	const normalized = (active ? correctCollectionBindings(target, corrected) : corrected).filter(
		(row) => !(active && /\/(?:SectionHeading|CardFrame)\.svelte$/.test(row.component))
	);
	if (!active) return normalized;
	const resolved = spec.required.map((p) => ({ name: p.name, component: p.component, pin: catalogPinFor(p.name, target) }));
	const byComp = new Map(resolved.map((r) => [r.component, r]));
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
		if (normalized.some((row) => row.kind === 'field' && row.component === entry.component)) continue;
		if (emptyProposal && !states.some((s) => 'fixtureProps' in s && (s.fixtureProps as Record<string, unknown> | undefined)?.[entry.component])) continue;
		normalized.push({ kind: 'field', component: entry.component, label: entry.name, ...entry.pin });
	}
	return normalized;
}
