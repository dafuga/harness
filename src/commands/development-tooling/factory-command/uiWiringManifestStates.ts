import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import { correctCollectionBindings } from './uiWiringCollections';
import { compositionSpecFor } from './uiWiringComposition';
import { feedbackWidgetStates, isFeedbackWidgetTarget } from './uiWiringFeedbackStates';
import { gallerySpecFor } from './uiWiringGallery';
import { rebindComponentPath } from './uiWiringInventory';
import { type correctNeedsBindings, isNeedsAnswerTarget, isNeedsListTarget } from './uiWiringNeedsCommand';
import { needsAnswerCanonicalReach } from './uiWiringNeedsStates';
import { buildNeedsAnswerExtraStates } from './uiWiringNeedsExtraStates';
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

function inlineChoiceReach(name: string) {
	const sending = stateKey(name) === 'disabled';
	if (!sending && stateKey(name) !== 'pendingapproval') return undefined;
	const select = { selector: 'button.ask-option', nth: 0 };
	const confirm = { selector: 'button[data-action="submitAnswer"]' };
	return {
		clicks: sending ? [select, confirm] : [select],
		actions: [
			{ prop: 'selectOption', outcome: 'resolves' as const, expectedCalls: 1 },
			{ prop: 'submitAnswer', outcome: 'pending' as const, expectedCalls: sending ? 1 : 0 }
		]
	};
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
		const listReach = isNeedsListTarget(target) ? inlineChoiceReach(name) : undefined;
		const reach = listReach ?? canonicalReach ?? (parsedReach.success ? parsedReach.data : undefined);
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
	if (isNeedsListTarget(target)) {
		const populated = states.find(s => stateKey(s.name) === 'populated' && 'fixtureProps' in s);
		if (populated && 'fixtureProps' in populated && populated.fixtureProps) {
			for (const [i, state] of states.entries()) {
				const reach = inlineChoiceReach(state.name);
				if (!reach) continue;
				const base = 'fixtureProps' in state && state.fixtureProps ? state.fixtureProps : populated.fixtureProps;
				const fixtureProps = JSON.parse(JSON.stringify(base));
				for (const props of Object.values(fixtureProps)) {
					if (!props || typeof props !== 'object') continue;
					if ('asks' in props && Array.isArray(props.asks) && props.asks[0]) {
						props.asks = [{ ...props.asks[0], confirm: 'deploy' }];
					}
					if ('ask' in props && props.ask && typeof props.ask === 'object') props.ask = { ...props.ask, confirm: 'deploy' };
				}
				const sending = stateKey(state.name) === 'disabled';
				states[i] = {
					name: state.name, fixtureProps, reach,
					when: sending ? 'Confirm pressed and the answer is in flight' : 'First option pressed',
					shows: sending ? 'Sending with repeat submission disabled' : 'Selected choice, effect, Confirm and Cancel'
				};
			}
		}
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
						shows: 'Header shows "Connection unknown" with grey dot (never "No computer linked"); error notice ("Could not load chat right now. Try again in a moment.") with "Try again" button (button.cos-retry-btn, 44px on phone) calling onRetry once',
						fixtureProps: withProps({ computers: [], messages: [], loadError: 'Could not load chat right now. Try again in a moment.' }),
						reach: { clicks: [{ selector: 'button.cos-retry-btn' }], action: { prop: 'onRetry', outcome: 'resolves' as const, expectedCalls: 1 }, expectedActionCalls: 1 }
					};
					continue;
				}
				if (stateKey(st.name) === 'loading') {
					states[i] = {
						name: 'loading',
						when: 'loading prop is true while fetching computers, messages, and session',
						shows: 'Header shows "Checking your computer..." with muted dot (never "No computer linked"); calm loading notice with disabled composer and Send button using app disabled token (>=4.5:1 contrast)',
						fixtureProps: withProps({ computers: [], messages: [], loading: true, loadError: null, session: { actor: null, configured: false, clientId: null, emailProof: null } })
					};
					continue;
				}
				if (stateKey(st.name) === 'empty') {
					states[i] = {
						name: 'empty',
						when: 'Live mode with a linked computer and no messages yet',
						shows: 'Header shows "Studio Mac · linked" with green dot, body shows one calm sentence ("No messages yet.") with no invented welcome message, composer ready',
						fixtureProps: withProps({ messages: [] })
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
				{ name: 'emptyNoComputer', when: 'Live mode after computers list loaded empty and no messages yet', shows: 'Header shows "No computer linked" with grey dot (never green), body shows "Link your Mac to chat with Chief of Staff.", Send button disabled with >=4.5:1 app disabled token contrast', fixtureProps: withProps({ computers: [], messages: [] }) },
				{ name: 'liveSent', when: 'sampleMode is false, user types a draft, clicks Send, and sendChiefMessage returns { status: "sent" } receipt', shows: 'Own sent message appears as the last yellow bubble with "Sent" under it and quiet note "Replies are not shown here yet.", composer cleared, 1 send call', fixtureProps: withProps({ sampleMode: false }), reach: { clicks: [{ selector: 'textarea.cos-composer-input', fill: 'Check the release status' }, { selector: 'button.cos-send-btn' }], expectDisabledBefore: ['button.cos-send-btn'], action: { prop: 'sendChiefMessage', outcome: 'resolves' as const, resolveValue: { id: 'msg-stub-1', status: 'sent' } }, expectedActionCalls: 1 } },
				{ name: 'repliesNotShown', when: 'Live message sent while replies are not streamed into this widget yet', shows: 'Calm notice "Replies are not shown here yet." visible above the composer after sending, 1 send call', fixtureProps: withProps({ sampleMode: false }), reach: { clicks: [{ selector: 'textarea.cos-composer-input', fill: 'Status check' }, { selector: 'button.cos-send-btn' }], expectDisabledBefore: ['button.cos-send-btn'], action: { prop: 'sendChiefMessage', outcome: 'resolves' as const, resolveValue: { id: 'msg-stub-2', status: 'sent' } }, expectedActionCalls: 1 } },
				{ name: 'refused', when: 'sampleMode is false and sendChiefMessage returns { status: "refused" }', shows: 'Banner shows "Not sent: your Mac has not answered recently. Your message is kept." (never "snapshot"), draft kept in field, no bubble added, 1 send call', fixtureProps: withProps({ sampleMode: false }), reach: { clicks: [{ selector: 'textarea.cos-composer-input', fill: 'Keep this draft on refused' }, { selector: 'button.cos-send-btn' }], expectDisabledBefore: ['button.cos-send-btn'], action: { prop: 'sendChiefMessage', outcome: 'resolves' as const, resolveValue: { id: 'msg-stub-r', status: 'refused' } }, expectedActionCalls: 1, expectValuesAfter: [{ selector: 'textarea.cos-composer-input', value: 'Keep this draft on refused' }] } },
				{ name: 'unconfirmed', when: 'sampleMode is false and sendChiefMessage returns { status: "unconfirmed" }', shows: 'Visible unconfirmed banner above composer with Try again reusing the same message id, draft kept in field and NEVER resent automatically by itself, no bubble added, 1 send call', fixtureProps: withProps({ sampleMode: false }), reach: { clicks: [{ selector: 'textarea.cos-composer-input', fill: 'Keep this draft on unconfirmed' }, { selector: 'button.cos-send-btn' }], expectDisabledBefore: ['button.cos-send-btn'], action: { prop: 'sendChiefMessage', outcome: 'resolves' as const, resolveValue: { id: 'msg-stub-u', status: 'unconfirmed' } }, expectedActionCalls: 1, expectValuesAfter: [{ selector: 'textarea.cos-composer-input', value: 'Keep this draft on unconfirmed' }] } },
				{ name: 'notSent', when: 'sampleMode is false and sendChiefMessage returns { status: "notSent" }', shows: 'Banner shows "Not sent: no connection. Your message is kept.", draft kept in field, no bubble added, 1 send call', fixtureProps: withProps({ sampleMode: false }), reach: { clicks: [{ selector: 'textarea.cos-composer-input', fill: 'Keep this draft on notSent' }, { selector: 'button.cos-send-btn' }], expectDisabledBefore: ['button.cos-send-btn'], action: { prop: 'sendChiefMessage', outcome: 'resolves' as const, resolveValue: { id: 'msg-stub-n', status: 'notSent' } }, expectedActionCalls: 1, expectValuesAfter: [{ selector: 'textarea.cos-composer-input', value: 'Keep this draft on notSent' }] } },
				{ name: 'updateApp', when: 'loadError reports the linked Mac app must be updated', shows: 'Visible banner "Update the Harness app on your Mac" above composer with Try again button', fixtureProps: withProps({ computers: [], messages: [], loadError: 'Update the Harness app on your Mac' }) },
				{ name: 'updatePage', when: 'loadError reports the Hub web page must be reloaded', shows: 'Visible banner "Reload this page to get the latest Hub." above composer with Try again button', fixtureProps: withProps({ computers: [], messages: [], loadError: 'Reload this page to get the latest Hub.' }) },
				{ name: 'sendFailed', when: 'sampleMode is false, user types a draft, clicks Send, and sendChiefMessage rejects', shows: 'Banner shows "Not sent: no connection. Your message is kept.", draft kept in field, no bubble added, 1 send call', fixtureProps: withProps({ sampleMode: false }), reach: { clicks: [{ selector: 'textarea.cos-composer-input', fill: 'Keep this draft on failure' }, { selector: 'button.cos-send-btn' }], expectDisabledBefore: ['button.cos-send-btn'], action: { prop: 'sendChiefMessage', outcome: 'rejects' as const, rejectMessage: 'Network unavailable' }, expectedActionCalls: 1, expectValuesAfter: [{ selector: 'textarea.cos-composer-input', value: 'Keep this draft on failure' }] } },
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
			for (const extra of buildNeedsAnswerExtraStates(fp, pageKey)) {
				if (!seen.has(stateKey(extra.name))) {
					seen.add(stateKey(extra.name));
					states.push(extra as (typeof states)[number]);
				}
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
