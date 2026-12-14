// @harness-uid u_kw7hf3onif
import type { BindingLike, NormalizablePlan, StateLike } from './uiWiringReplayNormalize.types';
import type { ComponentSlotMap } from './uiWiringSlotMap.types';

const BOARD_COMP = 'packages/reports/src/built/components/TasksBoard.svelte';
const TASK_CARD_COMP = 'packages/reports/src/built/components/TaskCard.svelte';
const ASK_FORM_COMP = 'packages/reports/src/built/components/AskAnswerForm.svelte';

export function isTasksBoardTarget(target: string): boolean {
	return /^TasksBoard$/i.test(target.trim());
}

const ASK_ROLLOUT = {
	id: 'agent-1:ask-rollout-1', itemId: 'ask-rollout-1', agentId: 'agent-1', owner: 'Chief of Staff',
	title: 'Release rollout order',
	question: 'Chief of Staff asks: which rollout order should we use for v13? Notes: https://example.com/notes',
	confirm: null,
	options: [
		{ label: 'Ship canary first', effect: 'Rolls out to 10% of traffic first.', recommended: true },
		{ label: 'Ship all at once', effect: 'Promotes all traffic immediately.' }
	],
	createdAt: '2026-12-14T09:00:00.000Z', updatedAt: '2026-12-14T09:00:00.000Z', syncedAt: '2026-12-14T09:00:00.000Z'
};

const ASK_WEBHOOKS = {
	id: 'agent-2:ask-webhooks-2', itemId: 'ask-webhooks-2', agentId: 'agent-2',
	title: 'Retry policy for webhooks',
	question: 'Choose backoff schedule for failed webhook deliveries.',
	confirm: null,
	options: [
		{ label: 'Exponential 5m', effect: 'Starts at 5m and backs off.', recommended: true },
		{ label: 'Fixed 2m', effect: 'Retries every 2 minutes.' },
		{ label: 'Hourly', effect: 'Retries once per hour.' },
		{ label: 'Manual only', effect: 'Waits for operator retry.' },
		{ label: 'Drop after 3', effect: 'Stops after three tries.' }
	],
	createdAt: '2026-12-14T09:10:00.000Z', updatedAt: '2026-12-14T09:10:00.000Z', syncedAt: '2026-12-14T09:10:00.000Z'
};

const ASK_DEPLOY = {
	id: 'agent-1:ask-deploy-3', itemId: 'ask-deploy-3', agentId: 'agent-1',
	title: 'Deploy v13 to production',
	question: 'Deploy v13 preview to production now? Checklist: https://example.com/v13',
	confirm: 'deploy',
	options: [
		{ label: 'Deploy now', effect: 'Publishes live worker and updates routes.', recommended: true },
		{ label: 'Hold until tomorrow', effect: 'Keeps current v12.1 live.' }
	],
	createdAt: '2026-12-14T09:20:00.000Z', updatedAt: '2026-12-14T09:20:00.000Z', syncedAt: '2026-12-14T09:20:00.000Z'
};

const ASK_REVIEW = {
	id: 'agent-3:ask-review-4', itemId: 'ask-review-4', agentId: 'agent-3',
	title: 'Delivery review for Calendar',
	question: 'Approve the Lisbon calendar delivery or request changes with a comment.',
	confirm: null,
	options: [
		{ label: 'Approve', effect: 'Marks delivery accepted.', recommended: true },
		{ label: 'Request changes', effect: 'Opens comment drawer before sending.' }
	],
	createdAt: '2026-12-14T09:25:00.000Z', updatedAt: '2026-12-14T09:25:00.000Z', syncedAt: '2026-12-14T09:25:00.000Z'
};

const makeTask = (id: string, project: string, title: string, status: string, detail: string) => ({ id, project, title, status, detail });

const TODO_ITEMS = [
	makeTask('t-todo-1', 'Harness Hub', 'Review mobile tabbar spacing', 'queued', 'Queued'),
	makeTask('t-todo-2', 'Calendar', 'Archive old recurring drafts', 'parked', 'Parked')
];
const IN_PROGRESS = [
	makeTask('t-prog-1', 'Harness Hub', 'Check tablet layout', 'running', 'Alex Rivera · Answered, back in progress'),
	makeTask('t-prog-2', 'Calendar', 'Lisbon DST boundary tests', 'running', 'Sam Example')
];
const BLOCKED_6 = [
	makeTask('t-blk-1', 'Bridge', 'Restore workspace bridge', 'blocked', 'Waiting on host reconnect'),
	makeTask('t-blk-2', 'Relay', 'Refresh tunnel certificate', 'blocked', 'Chief of Staff is checking a question'),
	makeTask('t-blk-3', 'Mobile', 'Verify simulator build', 'blocked', 'Waiting on runner'),
	makeTask('t-blk-4', 'Vault', 'Rotate signing key', 'blocked', 'Waiting on phone approval'),
	makeTask('t-blk-5', 'Sync', 'Backfill schedule index', 'blocked', 'Waiting on Mac'),
	makeTask('t-blk-6', 'Reports', 'Regenerate preview manifest', 'blocked', 'Waiting on build')
];
const DONE_6 = [
	makeTask('t-done-1', 'Harness Hub', 'Pin Scheduled calendar', 'done', 'Today'),
	makeTask('t-done-2', 'Harness Hub', 'Add Lisbon DST tests', 'done', 'Today'),
	makeTask('t-done-3', 'Settings', 'Format usage percent', 'done', 'Yesterday'),
	makeTask('t-done-4', 'Tasks', 'Fix filter sweep guard', 'done', 'Yesterday'),
	makeTask('t-done-5', 'Vault', 'Require explicit initial filter', 'done', 'Dec 12'),
	makeTask('t-done-6', 'Shell', 'Fix Escape focus return', 'done', 'Dec 11')
];

function buildColumns(opts: {
	asks?: unknown[];
	todo?: unknown[];
	inProgress?: unknown[];
	blocked?: { items: unknown[]; total: number; status: string; unavailableReason?: string; partial?: boolean };
	done?: { items: unknown[]; total: number; status: string; unavailableReason?: string; partial?: boolean };
} = {}) {
	const asks = opts.asks ?? [ASK_ROLLOUT, ASK_WEBHOOKS];
	const todo = opts.todo ?? TODO_ITEMS;
	const inProg = opts.inProgress ?? IN_PROGRESS;
	const blocked = opts.blocked ?? { items: BLOCKED_6, total: 770, status: 'ready' };
	const done = opts.done ?? { items: DONE_6, total: 550, status: 'ready' };
	return [
		{ id: 'needs-you', label: 'Needs you', items: asks, total: asks.length, status: 'ready' },
		{ id: 'todo', label: 'To do', items: todo, total: todo.length, status: 'ready' },
		{ id: 'blocked', label: 'Blocked', ...blocked },
		{ id: 'in-progress', label: 'In progress', items: inProg, total: inProg.length, status: 'ready' },
		{ id: 'done', label: 'Done · 7d', ...done }
	];
}

function boardProps(over: Record<string, unknown> = {}) {
	const asks = (over.asks as typeof ASK_ROLLOUT[] | undefined) ?? [ASK_ROLLOUT, ASK_WEBHOOKS];
	const tasks = (over.tasks as typeof IN_PROGRESS | undefined) ?? [...TODO_ITEMS, ...IN_PROGRESS, ...BLOCKED_6, ...DONE_6];
	const columns = (over.columns as unknown[] | undefined) ?? buildColumns({ asks });
	const firstAsk = asks[0] ?? ASK_ROLLOUT;
	const firstTask = tasks[0] ?? IN_PROGRESS[0];
	return {
		[BOARD_COMP]: { tasks, asks, columns, pendingAnswer: null, cardPhases: {}, unreadable: 0, sampleMode: false, loading: false, loadError: null, ...over },
		[TASK_CARD_COMP]: { task: firstTask, ask: firstAsk },
		[ASK_FORM_COMP]: { question: firstAsk.question, options: firstAsk.options, confirm: firstAsk.confirm, selected: null, disabled: false, freeText: '', focusFreeText: false, phase: 'idle' }
	};
}

export function tasksBoardDefaultBindings(comp = BOARD_COMP): BindingLike[] {
	const local = (targetComp: string, kind: 'field' | 'action', selector: string, label: string, prop: string, step: string): BindingLike => ({
		kind, selector, label, component: targetComp, prop, factory: 'ui-local', step, port: prop, apiRequest: 'local only',
		module: `output/built-factories/ui-local/steps/${step}/${step}.ts`, moduleSha256: null, definitionSha256: null
	});
	return [
		{ kind: 'field', selector: 'section.tb-col--progress', label: 'Tasks', component: comp, prop: 'tasks', factory: 'ReadTasks', step: 'read-tasks', port: 'tasks', apiRequest: 'GET /api/tasks', module: 'output/built-factories/ReadTasks/steps/read-tasks/read-tasks.ts', moduleSha256: null, definitionSha256: null },
		{ kind: 'field', selector: 'section.tb-col--needs', label: 'Open asks', component: comp, prop: 'asks', factory: 'ReadOpenAsks', step: 'read-open-asks', port: 'asks', apiRequest: 'GET /api/needs-you', module: 'output/built-factories/ReadOpenAsks/steps/read-open-asks/read-open-asks.ts', moduleSha256: null, definitionSha256: null },
		local(comp, 'field', 'div.tb-cols', 'Board columns (ReadTasksBoard)', 'columns', 'read-tasks-board'),
		local(comp, 'field', 'div.tb-toast', 'Pending undo answer (from wrapper)', 'pendingAnswer', 'pending-answer'),
		local(comp, 'field', 'div.tb-wrap', 'Card delivery phases (from wrapper)', 'cardPhases', 'card-phases'),
		local(comp, 'field', 'div.tb-unreadable', 'Unreadable asks count', 'unreadable', 'unreadable-asks'),
		local(comp, 'field', 'div.tb-banner--sample', 'Sample mode flag', 'sampleMode', 'sample-mode'),
		local(comp, 'field', 'div.tb-banner[data-status="loading"]', 'Loading flag', 'loading', 'board-status'),
		local(comp, 'field', 'div.tb-banner[data-status="error"]', 'Load error', 'loadError', 'board-status'),
		local(comp, 'action', 'button.tb-close', 'Close drawer', 'closeDrawer', 'close-drawer'),
		local(comp, 'action', 'section.tb-drawer', 'Drawer keyboard handler', 'drawerKeydown', 'drawer-keydown'),
		local(comp, 'action', 'button.tb-toast-undo', 'Undo pending answer', 'undo', 'undo-answer'),
		local(comp, 'action', 'button.tb-show-more', 'Show 20 more', 'showMore', 'show-more'),
		local(comp, 'action', 'button.tb-tab', 'Board column tab', 'selectTab', 'select-tab'),
		local(comp, 'action', 'button.tb-retry', 'Try again', 'onRetry', 'on-retry'),
		{ kind: 'field', selector: 'article.tb-card', label: 'Task card row', component: TASK_CARD_COMP, prop: 'task', factory: 'ReadTasks', step: 'read-tasks', port: 'tasks', apiRequest: 'GET /api/tasks', module: 'output/built-factories/ReadTasks/steps/read-tasks/read-tasks.ts', moduleSha256: null, definitionSha256: null },
		{ kind: 'field', selector: 'article.tb-card p.tb-question', label: 'Needs-you ask on card', component: TASK_CARD_COMP, prop: 'ask', factory: 'ReadOpenAsks', step: 'read-open-asks', port: 'asks', apiRequest: 'GET /api/needs-you', module: 'output/built-factories/ReadOpenAsks/steps/read-open-asks/read-open-asks.ts', moduleSha256: null, definitionSha256: null },
		{ kind: 'action', selector: 'button.tb-opt', label: 'Submit one-tap option', component: TASK_CARD_COMP, prop: 'submitAnswer', factory: 'SubmitAnswer', step: 'submit-answer', port: 'choice', apiRequest: 'POST /api/hub-home/chat', module: 'output/built-factories/SubmitAnswer/steps/submit-answer/submit-answer.ts', moduleSha256: null, definitionSha256: null },
		local(TASK_CARD_COMP, 'action', 'button.tb-other-btn', 'Other / reply', 'openDrawer', 'open-drawer'),
		local(ASK_FORM_COMP, 'field', 'p.tb-drawer-q', 'Drawer question', 'question', 'ask-question'),
		local(ASK_FORM_COMP, 'field', 'div.tb-drawer-opts', 'Drawer options', 'options', 'ask-options'),
		local(ASK_FORM_COMP, 'field', 'div.tb-confirm-box', 'Confirm category', 'confirm', 'ask-confirm'),
		local(ASK_FORM_COMP, 'field', 'div.tb-drawer-opts[data-selected]', 'Selected option', 'selected', 'ask-selected'),
		local(ASK_FORM_COMP, 'field', 'section.tb-drawer[data-disabled]', 'Disabled flag', 'disabled', 'ask-disabled'),
		local(ASK_FORM_COMP, 'field', 'textarea#tb-reply', 'Free-text reply', 'freeText', 'free-text'),
		local(ASK_FORM_COMP, 'field', 'textarea#tb-reply[data-focus]', 'Focus free-text', 'focusFreeText', 'focus-free-text'),
		local(ASK_FORM_COMP, 'field', 'section.tb-drawer[data-phase]', 'Submit phase', 'phase', 'ask-phase'),
		local(ASK_FORM_COMP, 'action', 'button.tb-drawer-opt', 'Select option', 'onSelect', 'select-option'),
		local(ASK_FORM_COMP, 'action', 'textarea#tb-reply', 'Edit free text', 'onFreeTextChange', 'free-text-input'),
		{ kind: 'action', selector: 'button.tb-btn-primary', label: 'Send drawer answer', component: ASK_FORM_COMP, prop: 'onSubmit', factory: 'SubmitAnswer', step: 'submit-answer', port: 'choice', apiRequest: 'POST /api/hub-home/chat', module: 'output/built-factories/SubmitAnswer/steps/submit-answer/submit-answer.ts', moduleSha256: null, definitionSha256: null },
		local(ASK_FORM_COMP, 'action', 'button.tb-btn-confirm', 'Confirm answer', 'onConfirm', 'confirm-answer'),
		local(ASK_FORM_COMP, 'action', 'button.tb-btn-sec', 'Cancel confirm', 'onCancelConfirm', 'cancel-confirm')
	];
}

export function tasksBoardSlotMap(comp = BOARD_COMP): ComponentSlotMap {
	return {
		component: comp,
		containerSelector: 'div.tb-wrap',
		slots: [
			{ selector: 'div.tb-cols', kind: 'body', label: 'Data-driven columns (3-5 side by side desktop, 2/row tablet, scrollable tabs phone)', source: 'columns' },
			{ selector: 'section.tb-col--needs', kind: 'body', label: 'Needs you TaskCards with Recommended first, 3+More, Other/reply (no form in card); drawer reuses AskAnswerForm', source: 'asks', emptyText: 'Nothing needs you right now.' },
			{ selector: 'div.tb-unreadable', kind: 'meta', label: 'Unreadable count notice ("N questions cannot be shown here")', source: 'unreadable', optional: true },
			{ selector: 'div.tb-banner', kind: 'meta', label: 'Sample/loading/loadError banner (Try again on error)', source: 'sampleMode | loadError', optional: true }
		]
	};
}

export function tasksBoardStates(): StateLike[] {
	const pop = boardProps();
	return [
		{ name: 'populated', when: 'Default board with 5 columns (Needs you, To do, Blocked 770, In progress, Done · 7d 550; 6 cards + Show 20 more)', shows: '5 columns (3-5 flexible: side by side desktop, 2/row tablet, scrollable tabs phone), Chief of Staff ask in Needs you, answered card in In progress, plain Blocked reasons, >=96px bottom clearance', fixtureProps: pop },
		{ name: 'columnsUnavailable', when: 'Blocked (noneLinked) and Done · 7d (noAnswer) are unavailable over the device connection', shows: 'Blocked shows "Link your Mac to see these" and Done · 7d shows "No linked Mac answered. Try again." (or "Update the Harness app on your Mac" for updateApp; never "offline") with "—" count', fixtureProps: boardProps({ columns: buildColumns({ blocked: { items: [], total: 0, status: 'unavailable', unavailableReason: 'noneLinked' }, done: { items: [], total: 0, status: 'unavailable', unavailableReason: 'noAnswer' } }) }) },
		{ name: 'partialDone', when: 'Older Mac app returns partial: true for Done · 7d', shows: 'Done · 7d shows quiet line "Some tasks may be missing" alongside its cards', fixtureProps: boardProps({ columns: buildColumns({ done: { items: DONE_6, total: 550, status: 'ready', partial: true } }) }) },
		{ name: 'tapped', when: 'Wrapper supplies pendingAnswer during 6s Undo window after option tap', shows: 'Card shows "Sending shortly" and Undo toast above phone tabbar/Chief button; clicking Undo calls wrapper undo', fixtureProps: boardProps({ pendingAnswer: { itemId: 'ask-rollout-1', optionLabel: 'Ship canary first' }, cardPhases: { 'ask-rollout-1': { phase: 'pending', choiceLabel: 'Ship canary first' } } }) },
		{ name: 'undone', when: 'User clicks Undo inside 6s window', shows: 'Calls wrapper undo once; card restores options', fixtureProps: boardProps({ pendingAnswer: { itemId: 'ask-rollout-1', optionLabel: 'Ship canary first' }, cardPhases: { 'ask-rollout-1': { phase: 'pending', choiceLabel: 'Ship canary first' } } }), reach: { clicks: [{ selector: 'button.tb-toast-undo' }], action: { prop: 'undo', outcome: 'resolves', expectedCalls: 1 }, expectedActionCalls: 1 } },
		{ name: 'sending', when: 'Wrapper marks card phase as sending while SubmitAnswer is in flight', shows: 'Shows "Sending..." while SubmitAnswer is pending', fixtureProps: boardProps({ cardPhases: { 'ask-rollout-1': { phase: 'sending', choiceLabel: 'Ship canary first' } } }) },
		{ name: 'sent', when: 'Wrapper marks card phase as sent after receipt', shows: 'Card fades out (~300ms, respects prefers-reduced-motion)', fixtureProps: boardProps({ cardPhases: { 'ask-rollout-1': { phase: 'sent', choiceLabel: 'Ship canary first' } } }) },
		{ name: 'refused', when: 'Wrapper marks card phase as refused', shows: 'Card returns with "Not sent: this question was out of date. Your choice is kept." and Try again', fixtureProps: boardProps({ cardPhases: { 'ask-rollout-1': { phase: 'refused', choiceLabel: 'Ship canary first', reason: 'Not sent: this question was out of date. Your choice is kept.' } } }) },
		{ name: 'confirmNeeded', when: 'User taps an option on a deploy/money/secret confirm ask', shows: 'Does NOT send; opens drawer with AskAnswerForm, tapped option preselected, Confirm/Cancel', fixtureProps: boardProps({ asks: [ASK_DEPLOY], columns: buildColumns({ asks: [ASK_DEPLOY] }) }), reach: { clicks: [{ selector: 'button.tb-opt', nth: 0 }], action: { prop: 'submitAnswer', outcome: 'resolves', expectedCalls: 0 }, expectedActionCalls: 0 } },
		{ name: 'requestChangesDrawer', when: 'User taps "Request changes" on a delivery review card', shows: 'Never sends on one tap; opens drawer with AskAnswerForm free-text focused', fixtureProps: boardProps({ asks: [ASK_REVIEW], columns: buildColumns({ asks: [ASK_REVIEW] }) }), reach: { clicks: [{ selector: 'button.tb-opt', nth: 1 }], action: { prop: 'submitAnswer', outcome: 'resolves', expectedCalls: 0 }, expectedActionCalls: 0 } },
		{ name: 'drawerOpen', when: 'User clicks "Other / reply" on a Needs you TaskCard', shows: 'Drawer opens (full screen on phone) composing AskAnswerForm with nothing preselected, text field focused, clickable links, one Send button', fixtureProps: pop, reach: { clicks: [{ selector: 'button.tb-other-btn', nth: 0 }] } },
		{ name: 'drawerEscape', when: 'User opens drawer then presses Escape', shows: 'Drawer closes and returns focus to opener button', fixtureProps: pop, reach: { clicks: [{ selector: 'button.tb-other-btn', nth: 0 }, { selector: 'section.tb-drawer', press: 'Escape' }], expectClosedAfter: ['section.tb-drawer'], expectFocusedAfter: 'button.tb-other-btn' } },
		{ name: 'freeText', when: 'User opens drawer and sends trimmed free-text reply via AskAnswerForm', shows: 'One Send button submits kind "answer" without option + trimmed text (disabled when empty)', fixtureProps: pop, reach: { clicks: [{ selector: 'button.tb-other-btn', nth: 0 }, { selector: 'textarea#tb-reply', fill: 'Use canary for 24h first.' }, { selector: 'button.tb-btn-primary' }], action: { prop: 'onSubmit', outcome: 'resolves', resolveValue: { status: 'sent' }, expectedCalls: 1 }, expectedActionCalls: 1 } },
		{ name: 'emptyNeedsYou', when: 'No open questions while other columns have tasks', shows: 'Needs you column shows "Nothing needs you right now."', fixtureProps: boardProps({ asks: [], columns: buildColumns({ asks: [] }) }) },
		{ name: 'empty', when: 'All columns have zero items', shows: 'Visible empty-state message "No tasks yet." across columns', fixtureProps: boardProps({ tasks: [], asks: [], columns: buildColumns({ asks: [], todo: [], inProgress: [], blocked: { items: [], total: 0, status: 'ready' }, done: { items: [], total: 0, status: 'ready' } }) }) },
		{ name: 'loading', when: 'loading prop is true while ReadTasksBoard loads', shows: 'Calm loading notice "Loading tasks…"', fixtureProps: boardProps({ tasks: [], asks: [], loading: true }) },
		{ name: 'error', when: 'loadError prop carries a load failure message', shows: 'Red error banner with 44px Try again button calling onRetry once', fixtureProps: boardProps({ tasks: [], asks: [], loadError: 'Could not load tasks right now. Try again in a moment.' }), reach: { clicks: [{ selector: 'button.tb-retry' }], action: { prop: 'onRetry', outcome: 'resolves', expectedCalls: 1 }, expectedActionCalls: 1 } },
		{ name: 'sampleSent', when: 'sampleMode is true and user taps an option', shows: '"Sample mode: nothing was sent." banner, card stays, 0 SubmitAnswer calls', fixtureProps: boardProps({ sampleMode: true }), reach: { clicks: [{ selector: 'button.tb-opt', nth: 0 }], action: { prop: 'submitAnswer', outcome: 'resolves', expectedCalls: 0 }, expectedActionCalls: 0 } },
		{ name: 'unreadable', when: 'unreadable > 0 in Needs you column', shows: '"2 questions cannot be shown here" shown at top of Needs you column', fixtureProps: boardProps({ unreadable: 2 }) },
		{ name: 'phoneTabs', when: 'Phone viewport (390px) shows 5 horizontally scrollable column tabs with counts and user taps To do', shows: 'Switches visible column with sideways-scrolling tab bar and zero page-level horizontal scroll', fixtureProps: pop, reach: { clicks: [{ selector: 'button.tb-tab', nth: 1 }] } },
		{ name: 'disabled', notApplicable: 'TasksBoard has no disabled page mode.' },
		{ name: 'offline', notApplicable: 'Offline banner is owned by HubPagesShell; per-column states are covered by columnsUnavailable.' },
		{ name: 'pending approval', notApplicable: 'Vault owns approval requests; TasksBoard covers open questions in Needs you.' }
	];
}

export function normalizeTasksBoardPlan<T extends NormalizablePlan>(plan: T): { changed: boolean } {
	if (!isTasksBoardTarget(plan.target)) return { changed: false };
	const canonStates = tasksBoardStates();
	const statesChanged = JSON.stringify(plan.states) !== JSON.stringify(canonStates);
	if (statesChanged) plan.states = canonStates;
	return { changed: statesChanged };
}
