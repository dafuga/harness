import { cardName, inferSlotKind } from './uiWiringSlotMapCards';
import type { BindingLike, ComponentSlot, ComponentSlotMap } from './uiWiringSlotMap.types';
import { hubPagesShellSlotMap, isHubPagesShellTarget } from './uiWiringShellStates';
import { isTasksBoardTarget, tasksBoardSlotMap } from './uiWiringTasksBoardStates';
import { draftReplyCardSlotMap, isDraftReplyCardTarget } from './uiWiringDraftReplyStates';
import { draftEditorSlotMap, isDraftEditorTarget } from './uiWiringDraftEditorStates';
import { agentChatSlotMap, isAgentChatTarget } from './uiWiringAgentChatStates';
import { sessionCardName, sessionCardSlotMap } from './uiWiringSessionCardStates';
import { chatBlockName, chatBlockSlotMap } from './uiWiringChatSharedStates';

function groupUncoveredFieldBindings(bindings: readonly BindingLike[], covered: ReadonlySet<string>): Map<string, BindingLike[]> {
	const byComp = new Map<string, BindingLike[]>();
	for (const b of bindings) {
		if (b.kind !== 'field' || covered.has(b.component)) continue;
		if (b.component.endsWith('/PageHeading.svelte') || b.prop === 'projectId') continue;
		const list = byComp.get(b.component) ?? [];
		list.push(b);
		byComp.set(b.component, list);
	}
	return byComp;
}

export function deriveGenericBindingSlotMaps(bindings: readonly BindingLike[], coveredComponents: ReadonlySet<string>): ComponentSlotMap[] {
	const out: ComponentSlotMap[] = [];
	for (const [component, list] of groupUncoveredFieldBindings(bindings, coveredComponents)) {
		const seenProps = new Set<string>();
		const slots: ComponentSlot[] = [];
		for (const b of list) {
			if (seenProps.has(b.prop)) continue;
			seenProps.add(b.prop);
			slots.push({ selector: b.selector, kind: inferSlotKind(b.selector, b.prop), source: b.prop });
		}
		if (slots.length) {
			out.push({ component, containerSelector: component.includes('/pages/') ? 'main' : `[data-part="${cardName(component)}"]`, slots });
		}
	}
	return out;
}

function homeSlots(): ComponentSlot[] {
	return [
		{ selector: 'a#pg-open-inbox', kind: 'button', label: 'Open inbox (/needs-you)', source: 'fixed:Open inbox' },
		{ selector: 'a#pg-view-blocked', kind: 'button', label: 'View blocked (/tasks?status=blocked)', source: 'fixed:View blocked' },
		{ selector: 'a#pg-view-tasks', kind: 'button', label: 'View tasks (/tasks)', source: 'fixed:View tasks' },
		{ selector: 'a#pg-view-agents', kind: 'button', label: 'View agents (/agents)', source: 'fixed:View agents' },
		{ selector: '.status-line .status-computers', kind: 'meta', label: 'Separate item with · separator (e.g. 1 linked computer: Mac)', source: 'computers[0].name', emptyText: 'No linked computers' },
		{ selector: '.status-line .status-quota', kind: 'meta', label: 'Provider + % left (e.g. Claude: 71% left; never raw id)', source: 'quota[0].provider + quota[0].limits[0].remainingPercent', formatter: 'capitalizeProviderPercentLeft', emptyText: 'No quota data' }
	];
}

function taskDetailSlots(): ComponentSlot[] {
	return [
		{ selector: 'main h1', kind: 'title', label: 'Task title via PageHeading only (never currentWork)', source: 'title', emptyText: 'Task not found' },
		{ selector: 'main .ny-project-identity .ny-eyebrow', kind: 'label', label: 'Project eyebrow above h1', source: 'project' },
		{ selector: 'main .ny-glyph', kind: 'preview', droppedReason: 'Omit 42px decorative glyph on TaskDetail; use clean text header with project eyebrow and status pill' },
		{ selector: 'main .ny-status', kind: 'badge', label: 'Status pill beside heading (stacked at 390px)', source: 'status', formatter: 'capitalize' },
		{ selector: 'main .ny-task-facts div strong', kind: 'meta', label: 'Agent (2-letter initials avatar + full name)', source: 'agent' },
		{ selector: 'main .ny-task-start strong', kind: 'date', label: 'Started', source: 'startedAt', formatter: 'timeLabel' },
		{ selector: 'main .ny-current-work h2', kind: 'body', label: 'Current work in card only (never h1 title)', source: 'currentWork' },
		{ selector: 'main .ny-latest-note p', kind: 'body', label: 'Latest note (with "Latest note" label above)', source: 'latestNote' },
		{ selector: 'a#pg-tasks', kind: 'button', label: 'Back link to /tasks', source: 'fixed:Tasks' },
		{ selector: 'button#pg-open-chat', kind: 'button', label: 'Open chat (gold token pair)', source: 'fixed:Open chat' }
	];
}

function settingsSlots(): ComponentSlot[] {
	return [
		{ selector: '.row-account .row-value', kind: 'body', label: 'Account', source: 'session.actor.name' },
		{ selector: 'button#pg-sign-out', kind: 'button', label: 'Sign out', source: 'fixed:Sign out' },
		{ selector: '.row-devices .row-value', kind: 'date', label: 'Devices: separate name/time columns (1 empty line)', source: 'devices[0].lastSeenAt', formatter: 'timeLabel', emptyText: 'No linked devices yet.' },
		{ selector: '.row-computers .row-value', kind: 'meta', label: 'Computers: separate name/status columns (explicit map; 1 empty)', source: 'computers[0].name', formatter: 'explicitStatusMap', emptyText: 'No linked computers yet.' },
		{ selector: '.row-usage .row-value', kind: 'meta', label: 'Usage: Provider + % left (never subscription-1; 1 empty line)', source: 'quota[0].provider + quota[0].limits[0].remainingPercent', formatter: 'capitalizeProviderPercentLeft', emptyText: 'No usage data yet.' },
		{ selector: '.row-projects .row-value', kind: 'date', label: 'Projects (one empty sentence only)', source: 'projects[0].createdAt', formatter: 'timeLabel', emptyText: 'No projects yet.' }
	];
}

export function deriveHomeAndSettingsSlotMaps(target: string, bindings: readonly BindingLike[]): ComponentSlotMap[] {
	const out: ComponentSlotMap[] = [];
	const pageComp = bindings.find((b) => b.component.endsWith(`/${target}.svelte`))?.component;
	if (target === 'HubHomePage' && pageComp) out.push({ component: pageComp, containerSelector: 'main', slots: homeSlots() });
	if (target === 'HubTaskDetailPage' && pageComp) out.push({ component: pageComp, containerSelector: 'main', slots: taskDetailSlots() });
	if (target === 'HubSettingsPage' && pageComp) {
		out.push({
			component: pageComp,
			containerSelector: 'section.card (max-width:960px; left-aligned in HubPagesShell content slot, no own margin:auto or horizontal padding)',
			slots: settingsSlots()
		});
	}
	return out;
}

export function deriveNeedsYouAnswerSlotMaps(target: string, bindings: readonly BindingLike[]): ComponentSlotMap[] {
	if (!/^(?:Hub)?NeedsYouAnswer(?:Page)?$/i.test(target)) return [];
	const out: ComponentSlotMap[] = [];
	const pageComp = bindings.find((b) => b.component.includes('/pages/'))?.component;
	const formComp = bindings.find((b) => b.component.endsWith('/AskAnswerForm.svelte'))?.component;
	if (pageComp) {
		out.push({ component: pageComp, containerSelector: 'main', slots: [{ selector: 'h1#ny-title', kind: 'title', label: 'PageHeading title', source: 'ask.title', emptyText: 'Question not found' }] });
	}
	if (formComp) {
		out.push({
			component: formComp,
			containerSelector: '[data-part="AskAnswerForm"]',
			slots: [
				{ selector: 'p.ask-question', kind: 'body', label: 'Question with clickable http/https links', source: 'question' },
				{ selector: 'ul.ask-options', kind: 'body', label: '2-col grid >=640px (1-col phone), Recommended first, Other/reply last', source: 'options' },
				{ selector: '#ny-confirm', kind: 'body', label: 'Confirm box + Confirm/Cancel inside form (confirming phase only)', source: 'confirm' }
			]
		});
	}
	return out;
}

function stateFrameSlotMap(bindings: readonly BindingLike[]): ComponentSlotMap {
	const comp = bindings.find((b) => /HubPageStateFrame\.svelte$/i.test(b.component))?.component ?? 'packages/reports/src/built/components/HubPageStateFrame.svelte';
	return {
		component: comp,
		containerSelector: 'main',
		slots: [
			{ selector: 'main h2', kind: 'title', label: 'Dark #0d1a26 heading ONLY when !hasData (with data render children only)', source: 'title' },
			{ selector: 'section.card', kind: 'meta', label: 'One card when !hasData; offline+hasData = children + thin line, no card', source: 'status' },
			{ selector: 'section.card p', kind: 'body', label: 'Plain-word error/offline text (no status codes or URLs)', source: 'errorMessage', optional: true },
			{ selector: 'button.btn-retry', kind: 'button', label: 'Try again / Trying... (1 call even on double click)', source: 'fixed:Try again' }
		]
	};
}

function chiefWidgetSlotMap(bindings: readonly BindingLike[]): ComponentSlotMap {
	const comp = bindings.find((b) => /ChiefOfStaffWidget\.svelte$/i.test(b.component))?.component ?? 'packages/reports/src/built/components/ChiefOfStaffWidget.svelte';
	return {
		component: comp,
		containerSelector: 'section.cos-widget, aside.cos-widget, div.cos-widget',
		tileVariantField: 'computers[0].online',
		slots: [
			{ selector: 'header.cos-widget-header .cos-actor', kind: 'label', droppedReason: 'Do not show signed-in person in header as computer owner' },
			{ selector: 'span.cos-widget-status', kind: 'meta', label: 'Computer · linked/offline (Sample mark); .cos-status-dot green ONLY when online', source: 'computers[0].name · computers[0].online', emptyText: 'No computer linked' },
			{ selector: 'div.cos-messages .cos-date-divider', kind: 'date', label: 'Lisbon date divider ("Dec 14", not HH:MM) via timeLabel', source: 'messages[0].time', formatter: 'timeLabel' },
			{ selector: 'div.cos-status-banner', kind: 'meta', label: 'Sample/queued/sent/refused/unconfirmed/error banner above composer', source: 'sampleMode | loadError', optional: true },
			{ selector: 'textarea.cos-composer-input', kind: 'body', source: 'draft', emptyText: 'Message Chief of Staff', optional: true },
			{ selector: 'button.cos-send-btn', kind: 'button', source: 'fixed:Send' }
		]
	};
}

export function deriveSpecialComponentSlotMaps(
	target: string,
	bindings: readonly BindingLike[],
	covered: Set<string>
): ComponentSlotMap[] {
	const out: ComponentSlotMap[] = [];
	if (/^HubPageStateFrame$/i.test(target)) {
		const m = stateFrameSlotMap(bindings);
		covered.add(m.component);
		out.push(m);
	}
	if (isHubPagesShellTarget(target)) {
		const m = hubPagesShellSlotMap();
		covered.add(m.component);
		out.push(m);
	}
	if (/^ChiefOfStaffWidget$/i.test(target) && bindings.some((b) => b.prop === 'computers')) {
		const m = chiefWidgetSlotMap(bindings);
		covered.add(m.component);
		out.push(m);
	}
	if (isTasksBoardTarget(target)) {
		const m = tasksBoardSlotMap();
		covered.add(m.component);
		out.push(m);
	}
	if (isDraftReplyCardTarget(target)) {
		const m = draftReplyCardSlotMap();
		covered.add(m.component);
		out.push(m);
	}
	if (isDraftEditorTarget(target)) {
		const m = draftEditorSlotMap();
		covered.add(m.component);
		out.push(m);
	}
	if (isAgentChatTarget(target)) { const m = agentChatSlotMap(); covered.add(m.component); out.push(m); }
	const sc = sessionCardName(target);
	if (sc) { const m = sessionCardSlotMap(sc); covered.add(m.component); out.push(m); }
	const cb = chatBlockName(target);
	if (cb) { const m = chatBlockSlotMap(cb); covered.add(m.component); out.push(m); }
	const projectDetailComp = bindings.find((b) => b.component.endsWith('/HubProjectDetailPage.svelte'))?.component;
	if (projectDetailComp && !covered.has(projectDetailComp)) {
		covered.add(projectDetailComp);
		out.push({
			component: projectDetailComp,
			containerSelector: 'section.hx-detail-card',
			slots: [
				{ selector: 'dl .hx-detail-row:nth-of-type(1) dd', kind: 'meta', label: 'Repository', source: 'project.sourceRepository', emptyText: 'Not linked' },
				{ selector: 'dl .hx-detail-row:nth-of-type(2) dd', kind: 'meta', label: 'Commit', source: 'project.collaborationCommit', emptyText: 'No commit yet' },
				{ selector: 'dl .hx-detail-row:nth-of-type(3) dd', kind: 'meta', label: 'Owner', source: 'project.ownerId' },
				{ selector: 'dl .hx-detail-row:nth-of-type(4) dd', kind: 'badge', label: 'Role', source: 'project.role', formatter: 'capitalize' },
				{ selector: 'dl .hx-detail-row:nth-of-type(5) dd', kind: 'date', label: 'Created', source: 'project.createdAt', formatter: 'timeLabel' }
			]
		});
	}
	const reminderComp = bindings.find((b) => b.component.endsWith('/ReminderCard.svelte'))?.component;
	if (reminderComp && !covered.has(reminderComp)) {
		covered.add(reminderComp);
		out.push({
			component: reminderComp,
			containerSelector: 'div.reminder-row',
			slots: [
				{ selector: '.reminder-title', kind: 'title', source: 'reminder.title' },
				{ selector: 'span.due-date', kind: 'date', label: 'Due', source: 'reminder.dueAt', formatter: 'timeLabel' },
				{ selector: 'span.pill', kind: 'badge', source: 'reminder.receiptState', formatter: 'explicitStatusMap' }
			]
		});
	}
	return out;
}
