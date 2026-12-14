// @harness-uid u_kw7hf3onif
import type { BindingLike, NormalizablePlan, StateLike } from './uiWiringReplayNormalize.types';
import type { ComponentSlotMap } from './uiWiringSlotMap.types';

const BOARD_COMP = 'packages/reports/src/built/components/TasksBoard.svelte';

export function isTasksBoardTarget(target: string): boolean {
	return /^TasksBoard$/i.test(target.trim());
}

const ASK_ROLLOUT = {
	id: 'agent-1:ask-rollout-1',
	itemId: 'ask-rollout-1',
	agentId: 'agent-1',
	title: 'Release rollout order',
	question: 'Which rollout order should we use for v13? Release notes: https://example.com/notes',
	confirm: null,
	options: [
		{ label: 'Ship canary first', effect: 'Rolls out to 10% of traffic first.', recommended: true },
		{ label: 'Ship all at once', effect: 'Promotes all traffic immediately.' }
	],
	createdAt: '2026-12-14T09:00:00.000Z',
	updatedAt: '2026-12-14T09:00:00.000Z',
	syncedAt: '2026-12-14T09:00:00.000Z'
};

const ASK_WEBHOOKS = {
	id: 'agent-2:ask-webhooks-2',
	itemId: 'ask-webhooks-2',
	agentId: 'agent-2',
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
	createdAt: '2026-12-14T09:10:00.000Z',
	updatedAt: '2026-12-14T09:10:00.000Z',
	syncedAt: '2026-12-14T09:10:00.000Z'
};

const ASK_DEPLOY = {
	id: 'agent-1:ask-deploy-3',
	itemId: 'ask-deploy-3',
	agentId: 'agent-1',
	title: 'Deploy v13 to production',
	question: 'Deploy v13 preview to production now? Checklist: https://example.com/v13',
	confirm: 'deploy',
	options: [
		{ label: 'Deploy now', effect: 'Publishes live worker and updates routes.', recommended: true },
		{ label: 'Hold until tomorrow', effect: 'Keeps current v12.1 live.' }
	],
	createdAt: '2026-12-14T09:20:00.000Z',
	updatedAt: '2026-12-14T09:20:00.000Z',
	syncedAt: '2026-12-14T09:20:00.000Z'
};

const ASK_REVIEW = {
	id: 'agent-3:ask-review-4',
	itemId: 'ask-review-4',
	agentId: 'agent-3',
	title: 'Delivery review for Calendar',
	question: 'Approve the Lisbon calendar delivery or request changes with a comment.',
	confirm: null,
	options: [
		{ label: 'Approve', effect: 'Marks delivery accepted.', recommended: true },
		{ label: 'Request changes', effect: 'Opens comment drawer before sending.' }
	],
	createdAt: '2026-12-14T09:25:00.000Z',
	updatedAt: '2026-12-14T09:25:00.000Z',
	syncedAt: '2026-12-14T09:25:00.000Z'
};

const makeTask = (id: string, project: string, title: string, status: string, detail: string) => ({
	id,
	project,
	title,
	status,
	detail
});

const IN_PROGRESS = [
	makeTask('t-prog-1', 'Harness Hub', 'Check tablet layout', 'running', 'Alex Rivera'),
	makeTask('t-prog-2', 'Calendar', 'Lisbon DST boundary tests', 'running', 'Sam Example')
];

const BLOCKED_6 = [
	makeTask('t-blk-1', 'Bridge', 'Restore workspace bridge', 'blocked', 'Waiting on host'),
	makeTask('t-blk-2', 'Relay', 'Refresh tunnel certificate', 'blocked', 'Needs renewal'),
	makeTask('t-blk-3', 'Mobile', 'Verify simulator build', 'blocked', 'Waiting on runner'),
	makeTask('t-blk-4', 'Vault', 'Rotate signing key', 'blocked', 'Waiting on approval'),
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
	inProgress?: unknown[];
	blocked?: { items: unknown[]; total: number; status: string; unavailableReason?: string; partial?: boolean };
	done?: { items: unknown[]; total: number; status: string; unavailableReason?: string; partial?: boolean };
} = {}) {
	const asks = opts.asks ?? [ASK_ROLLOUT, ASK_WEBHOOKS];
	const inProg = opts.inProgress ?? IN_PROGRESS;
	const blocked = opts.blocked ?? { items: BLOCKED_6, total: 770, status: 'ready' };
	const done = opts.done ?? { items: DONE_6, total: 550, status: 'ready' };
	return [
		{ id: 'needs-you', label: 'Needs you', items: asks, total: asks.length, status: 'ready' },
		{ id: 'in-progress', label: 'In progress', items: inProg, total: inProg.length, status: 'ready' },
		{ id: 'blocked', label: 'Blocked', ...blocked },
		{ id: 'done', label: 'Done · 7d', ...done }
	];
}

function boardProps(over: Record<string, unknown> = {}) {
	const asks = (over.asks as unknown[] | undefined) ?? [ASK_ROLLOUT, ASK_WEBHOOKS];
	const tasks = (over.tasks as unknown[] | undefined) ?? [...IN_PROGRESS, ...BLOCKED_6, ...DONE_6];
	const columns = (over.columns as unknown[] | undefined) ?? buildColumns({ asks });
	return {
		[BOARD_COMP]: {
			tasks,
			asks,
			columns,
			unreadable: 0,
			sampleMode: false,
			loading: false,
			loadError: null,
			...over
		}
	};
}

export function tasksBoardDefaultBindings(comp = BOARD_COMP): BindingLike[] {
	const local = (kind: 'field' | 'action', selector: string, label: string, prop: string, step: string): BindingLike => ({
		kind, selector, label, component: comp, prop, factory: 'ui-local', step, port: prop, apiRequest: 'local only',
		module: `output/built-factories/ui-local/steps/${step}/${step}.ts`, moduleSha256: null, definitionSha256: null
	});
	return [
		{ kind: 'field', selector: 'section.tb-col--progress', label: 'Tasks', component: comp, prop: 'tasks', factory: 'ReadTasks', step: 'read-tasks', port: 'tasks', apiRequest: 'GET /api/tasks', module: 'output/built-factories/ReadTasks/steps/read-tasks/read-tasks.ts', moduleSha256: null, definitionSha256: null },
		{ kind: 'field', selector: 'section.tb-col--needs', label: 'Open asks', component: comp, prop: 'asks', factory: 'ReadOpenAsks', step: 'read-open-asks', port: 'asks', apiRequest: 'GET /api/needs-you', module: 'output/built-factories/ReadOpenAsks/steps/read-open-asks/read-open-asks.ts', moduleSha256: null, definitionSha256: null },
		local('field', 'div.tb-cols', 'Board columns', 'columns', 'board-columns'),
		local('field', 'div.tb-unreadable', 'Unreadable asks count', 'unreadable', 'unreadable-asks'),
		local('field', 'div.tb-wrap', 'Sample mode flag', 'sampleMode', 'sample-mode'),
		local('field', 'div.tb-banner[data-status="loading"]', 'Loading flag', 'loading', 'board-status'),
		local('field', 'div.tb-banner[data-status="error"]', 'Load error', 'loadError', 'board-status'),
		{ kind: 'action', selector: 'button.tb-opt', label: 'Submit answer', component: comp, prop: 'submitAnswer', factory: 'SubmitAnswer', step: 'submit-answer', port: 'choice', apiRequest: 'POST /api/hub-home/chat', module: 'output/built-factories/SubmitAnswer/steps/submit-answer/submit-answer.ts', moduleSha256: null, definitionSha256: null },
		local('action', 'button.tb-other-btn', 'Other / reply', 'openDrawer', 'open-drawer'),
		local('action', 'button.tb-close', 'Close drawer', 'closeDrawer', 'close-drawer'),
		local('action', 'section.tb-drawer', 'Drawer keyboard handler', 'drawerKeydown', 'drawer-keydown'),
		local('action', 'textarea#tb-reply', 'Free-text reply input', 'onFreeTextChange', 'free-text-input'),
		local('action', 'button.tb-btn-primary', 'Send drawer reply', 'sendDrawerReply', 'send-drawer-reply'),
		local('action', 'button.tb-toast-undo', 'Undo', 'undoAnswer', 'undo-answer'),
		local('action', 'button.tb-show-more', 'Show 20 more', 'showMore', 'show-more'),
		local('action', 'button.tb-tab', 'Board column tab', 'selectTab', 'select-tab'),
		local('action', 'button.tb-retry', 'Try again', 'onRetry', 'on-retry')
	];
}

export function tasksBoardSlotMap(comp = BOARD_COMP): ComponentSlotMap {
	return {
		component: comp,
		containerSelector: 'div.tb-wrap',
		slots: [
			{ selector: 'div.tb-cols', kind: 'body', label: 'Data-driven columns (4 desktop, 2x2 tablet, tabs phone; no inner scroll)', source: 'columns' },
			{ selector: 'section.tb-col--needs', kind: 'body', label: 'Needs you cards with Recommended first, 3+More, Other/reply (no card input)', source: 'asks', emptyText: 'Nothing needs you right now.' },
			{ selector: 'div.tb-unreadable', kind: 'meta', label: 'Unreadable count notice ("N questions cannot be shown here")', source: 'unreadable', optional: true },
			{ selector: 'div.tb-banner', kind: 'meta', label: 'Sample/loading/loadError banner (Try again on error)', source: 'sampleMode | loadError', optional: true }
		]
	};
}

export function tasksBoardStates(): StateLike[] {
	const pop = boardProps();
	return [
		{ name: 'populated', when: 'Default board with 4 columns (Needs you, In progress, Blocked 770, Done · 7d 550; 6 cards + Show 20 more)', shows: '4 columns on desktop, 2x2 on tablet, tabs with counts on phone; Recommended option first, >4 options as 3 + More, Other / reply, no input on cards', fixtureProps: pop },
		{ name: 'columnsUnavailable', when: 'Blocked (noneLinked) and Done · 7d (noAnswer) are unavailable over the device connection', shows: 'Blocked shows "Link your Mac to see these" and Done · 7d shows "No linked Mac answered. Try again." (with Try again button, never "offline") and "—" count, never "0"', fixtureProps: boardProps({ columns: buildColumns({ blocked: { items: [], total: 0, status: 'unavailable', unavailableReason: 'noneLinked' }, done: { items: [], total: 0, status: 'unavailable', unavailableReason: 'noAnswer' } }) }) },
		{ name: 'partialDone', when: 'Older Mac app returns partial: true for Done · 7d', shows: 'Done · 7d column shows quiet line "Some tasks may be missing" alongside its cards', fixtureProps: boardProps({ columns: buildColumns({ done: { items: DONE_6, total: 550, status: 'ready', partial: true } }) }) },
		{ name: 'tapped', when: 'User taps a non-confirm option on a Needs you card', shows: 'Card shows "Sending shortly" and 6s Undo toast above phone tabbar ("Answer: Ship canary first. Undo"); 0 calls during undo window', fixtureProps: pop, reach: { clicks: [{ selector: 'button.tb-opt', nth: 0 }], action: { prop: 'submitAnswer', outcome: 'resolves', expectedCalls: 0 }, expectedActionCalls: 0 } },
		{ name: 'undone', when: 'User taps an option then clicks Undo inside 6 seconds', shows: 'Toast closes, card restores options, 0 SubmitAnswer calls', fixtureProps: pop, reach: { clicks: [{ selector: 'button.tb-opt', nth: 0 }, { selector: 'button.tb-toast-undo' }], action: { prop: 'submitAnswer', outcome: 'resolves', expectedCalls: 0 }, expectedActionCalls: 0 } },
		{ name: 'sending', when: 'SubmitAnswer is in flight after sending an answer', shows: 'Shows "Sending..." while SubmitAnswer is pending', fixtureProps: pop, reach: { clicks: [{ selector: 'button.tb-other-btn', nth: 0 }, { selector: 'textarea#tb-reply', fill: 'Ship canary first.' }, { selector: 'button.tb-btn-primary' }], action: { prop: 'submitAnswer', outcome: 'pending', expectedCalls: 1 }, expectedActionCalls: 1 } },
		{ name: 'sent', when: 'SubmitAnswer returns receipt status "sent"', shows: 'Card fades out (~300ms, respects prefers-reduced-motion)', fixtureProps: pop, reach: { clicks: [{ selector: 'button.tb-other-btn', nth: 0 }, { selector: 'textarea#tb-reply', fill: 'Ship canary first.' }, { selector: 'button.tb-btn-primary' }], action: { prop: 'submitAnswer', outcome: 'resolves', resolveValue: { status: 'sent' }, expectedCalls: 1 }, expectedActionCalls: 1 } },
		{ name: 'refused', when: 'SubmitAnswer returns status "refused"', shows: 'Card returns with plain-word reason "Not sent: this question was out of date. Your choice is kept." and Try again button', fixtureProps: pop, reach: { clicks: [{ selector: 'button.tb-other-btn', nth: 0 }, { selector: 'textarea#tb-reply', fill: 'Ship canary first.' }, { selector: 'button.tb-btn-primary' }], action: { prop: 'submitAnswer', outcome: 'resolves', resolveValue: { status: 'refused', reason: 'question-changed' }, expectedCalls: 1 }, expectedActionCalls: 1 } },
		{ name: 'confirmNeeded', when: 'User taps an option on a deploy/money/secret confirm ask', shows: 'Does NOT send; opens drawer with tapped option preselected and Confirm/Cancel (confirmed:true only on Confirm)', fixtureProps: boardProps({ asks: [ASK_DEPLOY], columns: buildColumns({ asks: [ASK_DEPLOY] }) }), reach: { clicks: [{ selector: 'button.tb-opt', nth: 0 }], action: { prop: 'submitAnswer', outcome: 'resolves', expectedCalls: 0 }, expectedActionCalls: 0 } },
		{ name: 'requestChangesDrawer', when: 'User taps "Request changes" on a delivery review card', shows: 'Never sends on one tap; opens drawer with free-text field focused', fixtureProps: boardProps({ asks: [ASK_REVIEW], columns: buildColumns({ asks: [ASK_REVIEW] }) }), reach: { clicks: [{ selector: 'button.tb-opt', nth: 1 }], action: { prop: 'submitAnswer', outcome: 'resolves', expectedCalls: 0 }, expectedActionCalls: 0 } },
		{ name: 'drawerOpen', when: 'User clicks "Other / reply" on a Needs you card', shows: 'Drawer opens (full screen on phone) composing AskAnswerForm with nothing preselected, text field focused, clickable links, one Send button; Escape closes and returns focus', fixtureProps: pop, reach: { clicks: [{ selector: 'button.tb-other-btn', nth: 0 }] } },
		{ name: 'drawerEscape', when: 'User opens drawer then presses Escape', shows: 'Drawer closes and returns focus to opener button', fixtureProps: pop, reach: { clicks: [{ selector: 'button.tb-other-btn', nth: 0 }, { selector: 'section.tb-drawer', press: 'Escape' }], expectClosedAfter: ['section.tb-drawer'], expectFocusedAfter: 'button.tb-other-btn' } },
		{ name: 'freeText', when: 'User opens drawer and sends trimmed free-text reply', shows: 'One Send button submits kind "answer" without option + trimmed text (disabled when empty)', fixtureProps: pop, reach: { clicks: [{ selector: 'button.tb-other-btn', nth: 0 }, { selector: 'textarea#tb-reply', fill: 'Use canary for 24h first.' }, { selector: 'button.tb-btn-primary' }], action: { prop: 'submitAnswer', outcome: 'resolves', resolveValue: { status: 'sent' }, expectedCalls: 1 }, expectedActionCalls: 1 } },
		{ name: 'emptyNeedsYou', when: 'No open questions while other columns have tasks', shows: 'Needs you column shows "Nothing needs you right now."', fixtureProps: boardProps({ asks: [], columns: buildColumns({ asks: [] }) }) },
		{ name: 'allEmpty', when: 'All columns have zero items', shows: 'Visible empty-state message "No tasks yet." across columns', fixtureProps: boardProps({ tasks: [], asks: [], columns: buildColumns({ asks: [], inProgress: [], blocked: { items: [], total: 0, status: 'ready' }, done: { items: [], total: 0, status: 'ready' } }) }) },
		{ name: 'loading', when: 'loading prop is true while tasks/asks load', shows: 'Calm loading notice "Loading tasks…"', fixtureProps: boardProps({ tasks: [], asks: [], loading: true }) },
		{ name: 'loadError', when: 'loadError prop carries a load failure message', shows: 'Red error banner "Could not load tasks right now. Try again in a moment." with 44px Try again button calling onRetry once', fixtureProps: boardProps({ tasks: [], asks: [], loadError: 'Could not load tasks right now. Try again in a moment.' }), reach: { clicks: [{ selector: 'button.tb-retry' }], action: { prop: 'onRetry', outcome: 'resolves', expectedCalls: 1 }, expectedActionCalls: 1 } },
		{ name: 'sampleSent', when: 'sampleMode is true and user taps an option', shows: '"Sample mode: nothing was sent." banner, card stays, 0 SubmitAnswer calls', fixtureProps: boardProps({ sampleMode: true }), reach: { clicks: [{ selector: 'button.tb-opt', nth: 0 }], action: { prop: 'submitAnswer', outcome: 'resolves', expectedCalls: 0 }, expectedActionCalls: 0 } },
		{ name: 'unreadable', when: 'unreadable > 0 in Needs you column', shows: '"2 questions cannot be shown here" shown at top of Needs you column', fixtureProps: boardProps({ unreadable: 2 }) },
		{ name: 'phoneTabs', when: 'Phone viewport (390px) shows 4 column tabs with counts (Needs you first) and user taps In progress', shows: 'Switches visible column with zero horizontal scroll', fixtureProps: pop, reach: { clicks: [{ selector: 'button.tb-tab', nth: 1 }] } },
		{ name: 'disabled', notApplicable: 'TasksBoard has no disabled page mode.' },
		{ name: 'offline', notApplicable: 'Offline connectivity banner is owned by HubPagesShell; per-column offline is covered by columnsUnavailable.' },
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
