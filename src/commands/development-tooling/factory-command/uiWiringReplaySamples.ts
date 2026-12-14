// @harness-uid u_kw7hf3onif
import type { BindingLike, StateLike } from './uiWiringReplayNormalize.types';

const STATE_FRAME_COMP = 'packages/reports/src/built/components/HubPageStateFrame.svelte';

export const V12_SAMPLE_FACTORIES = [
	{
		id: 'ReadTasks',
		name: 'ReadTasks',
		title: 'Read tasks',
		summary: 'Reads live workspace tasks from GET /api/tasks.',
		plainSummary: 'Loads the workspace task list with live status and assignment.',
		group: 'hub-operations',
		projectName: 'Example Project',
		preview: { scenario: 'plan-sheet', state: 'plan-sheet', viewport: 'sheet', thumbUrl: '/part-previews/sample-factory-thumb.webp', fullUrl: '/part-previews/sample-factory-full.webp' },
		mode: 'live',
		stepCount: 2,
		stepNames: ['read-tasks', 'format-status'],
		apiRequests: ['GET /api/tasks'],
		mockModes: ['live', 'sample'],
		consumerCount: 2,
		approved: true,
		built: true,
		status: 'approved'
	},
	{
		id: 'ReadAgents',
		name: 'ReadAgents',
		title: 'Read agents',
		summary: 'Reads active coding agents from GET /api/agents.',
		plainSummary: 'Shows which agents are running, idle, or waiting on a machine.',
		group: 'hub-operations',
		projectName: 'Example Project',
		preview: { scenario: 'plan-sheet', state: 'plan-sheet', viewport: 'sheet', thumbUrl: '/part-previews/sample-factory-thumb.webp', fullUrl: '/part-previews/sample-factory-full.webp' },
		mode: 'live',
		stepCount: 2,
		stepNames: ['read-agents', 'join-hosts'],
		apiRequests: ['GET /api/agents'],
		mockModes: ['live', 'sample'],
		consumerCount: 2,
		approved: true,
		built: true,
		status: 'approved'
	},
	{
		id: 'SubmitFeedback',
		name: 'SubmitFeedback',
		title: 'Submit feedback',
		summary: 'Submits user feedback and cropped screenshot via POST /api/feedback.',
		plainSummary: 'Sends a note and cropped screenshot from the Hub top bar.',
		group: 'hub-operations',
		projectName: 'Example Project',
		preview: null,
		mode: 'live',
		stepCount: 3,
		stepNames: ['validate-note', 'check-image', 'post-feedback'],
		apiRequests: ['POST /api/feedback'],
		mockModes: ['live', 'sample'],
		consumerCount: 1,
		approved: true,
		built: true,
		status: 'approved'
	},
	{
		id: 'UIPlanFactory',
		name: 'UIPlanFactory',
		title: 'UI plan factory',
		summary: 'Plans page sections, wiring bindings, slot maps, and fixture states.',
		plainSummary: 'Turns an approved design board into a typed wiring plan.',
		group: 'build-pipeline',
		projectName: 'Example Project',
		preview: { scenario: 'plan-sheet', state: 'plan-sheet', viewport: 'sheet', thumbUrl: '/part-previews/sample-factory-thumb.webp', fullUrl: '/part-previews/sample-factory-full.webp' },
		mode: 'live',
		stepCount: 8,
		stepNames: ['load-and-capture', 'infer-data', 'plan-sections', 'save-plan'],
		apiRequests: [],
		mockModes: ['live', 'mock'],
		consumerCount: 1,
		approved: true,
		built: true,
		status: 'approved'
	},
	{
		id: 'UIBuildFactory',
		name: 'UIBuildFactory',
		title: 'UI build factory',
		summary: 'Generates Svelte components, verifies wiring, and captures device proofs.',
		plainSummary: 'Builds verified Svelte parts from a pinned plan across desktop, tablet, and phone.',
		group: 'build-pipeline',
		projectName: 'Example Project',
		preview: { scenario: 'plan-sheet', state: 'plan-sheet', viewport: 'sheet', thumbUrl: '/part-previews/sample-factory-thumb.webp', fullUrl: '/part-previews/sample-factory-full.webp' },
		mode: 'live',
		stepCount: 6,
		stepNames: ['verify-plan', 'code-part', 'test-states', 'capture-proof'],
		apiRequests: [],
		mockModes: ['live', 'mock'],
		consumerCount: 1,
		approved: true,
		built: true,
		status: 'approved'
	}
];

export const HUB_PAGE_STATE_FRAME_BINDINGS: BindingLike[] = [
	{ kind: 'field', selector: 'main h2', label: 'Page title', component: STATE_FRAME_COMP, prop: 'title', factory: 'ui-local', step: 'title', port: 'title', apiRequest: 'local only', module: 'output/built-factories/ui-local/steps/title/title.ts', moduleSha256: null, definitionSha256: null },
	{ kind: 'field', selector: 'section.card', label: 'Frame status', component: STATE_FRAME_COMP, prop: 'status', factory: 'ui-local', step: 'status', port: 'status', apiRequest: 'local only', module: 'output/built-factories/ui-local/steps/status/status.ts', moduleSha256: null, definitionSha256: null },
	{ kind: 'field', selector: 'main', label: 'Has loaded data', component: STATE_FRAME_COMP, prop: 'hasData', factory: 'ui-local', step: 'has-data', port: 'hasData', apiRequest: 'local only', module: 'output/built-factories/ui-local/steps/has-data/has-data.ts', moduleSha256: null, definitionSha256: null },
	{ kind: 'field', selector: 'section.card p', label: 'Plain-word error message', component: STATE_FRAME_COMP, prop: 'errorMessage', factory: 'ui-local', step: 'error-message', port: 'errorMessage', apiRequest: 'local only', module: 'output/built-factories/ui-local/steps/error-message/error-message.ts', moduleSha256: null, definitionSha256: null },
	{ kind: 'field', selector: 'button.btn-retry', label: 'Retrying flag', component: STATE_FRAME_COMP, prop: 'retrying', factory: 'ui-local', step: 'retrying', port: 'retrying', apiRequest: 'local only', module: 'output/built-factories/ui-local/steps/retrying/retrying.ts', moduleSha256: null, definitionSha256: null },
	{ kind: 'action', selector: 'button.btn-retry', label: 'Try again', component: STATE_FRAME_COMP, prop: 'onRetry', factory: 'ui-local', step: 'retry', port: 'onRetry', apiRequest: 'local only', module: 'output/built-factories/ui-local/steps/retry/retry.ts', moduleSha256: null, definitionSha256: null }
];

export const HUB_PAGE_STATE_FRAME_STATES = [
	{
		name: 'populated',
		when: 'Route data is ready (status="ready", hasData=true)',
		shows: 'Renders ONLY the route children (NO frame heading; child page owns its PageHeading)',
		fixtureProps: { [STATE_FRAME_COMP]: { title: 'Home', status: 'ready', hasData: true, errorMessage: null, retrying: false } }
	},
	{
		name: 'loading',
		when: 'Initial load with no data yet (status="loading", hasData=false)',
		shows: 'Dark #0d1a26 frame heading (only when !hasData) and one loading card showing only "Loading..." with skeleton (no chip)',
		fixtureProps: { [STATE_FRAME_COMP]: { title: 'Home', status: 'loading', hasData: false, errorMessage: null, retrying: false } }
	},
	{
		name: 'refreshing',
		when: 'Background refresh while previous data is already on screen (status="loading", hasData=true)',
		shows: 'Renders ONLY the existing route children (NO frame heading, no loading card)',
		fixtureProps: { [STATE_FRAME_COMP]: { title: 'Home', status: 'loading', hasData: true, errorMessage: null, retrying: false } }
	},
	{
		name: 'error',
		when: 'Initial load failed (status="error", hasData=false); user double-clicks Try again',
		shows: 'Dark #0d1a26 frame heading (!hasData) and one error card: "We could not load this page." (no status codes/URLs) + "Try again" button (1 onRetry call even on double click)',
		fixtureProps: { [STATE_FRAME_COMP]: { title: 'Home', status: 'error', hasData: false, errorMessage: 'We could not load this page.', retrying: false } },
		reach: {
			clicks: [{ selector: 'button.btn-retry', doubleClick: true }],
			action: { prop: 'onRetry', outcome: 'resolves' },
			expectedActionCalls: 1
		}
	},
	{
		name: 'offline',
		when: 'Device is offline (status="offline", hasData=false); user clicks Try again',
		shows: 'Dark #0d1a26 frame heading (!hasData) and one offline card: "You are offline. Pages you already opened stay readable." + "Try again" (with hasData=true: children stay + one thin line, no card, no heading)',
		fixtureProps: { [STATE_FRAME_COMP]: { title: 'Home', status: 'offline', hasData: false, errorMessage: null, retrying: false } },
		reach: {
			clicks: [{ selector: 'button.btn-retry' }],
			action: { prop: 'onRetry', outcome: 'resolves' },
			expectedActionCalls: 1
		}
	},
	{
		name: 'disabled',
		when: 'Retry request is in flight (status="error", hasData=false, retrying=true)',
		shows: 'Dark #0d1a26 frame heading (!hasData) and one error card: "We could not load this page." with disabled "Trying..." button (aria-disabled="true")',
		fixtureProps: { [STATE_FRAME_COMP]: { title: 'Home', status: 'error', hasData: false, errorMessage: 'We could not load this page.', retrying: true } }
	},
	{ name: 'empty', notApplicable: 'Empty collection/null-record state is owned by the child page rendered inside HubPageStateFrame' },
	{ name: 'pending approval', notApplicable: 'Approval state is owned by pages with approval workflows (e.g. Vault, NeedsYouAnswer)' }
] as StateLike[];

export const MIXED_TASKS_SAMPLE = [
	{ id: 'task-1', title: 'Restore workspace bridge', status: 'blocked', project: 'Example Project', assignedAgent: 'Sam Example', assignedAt: '2026-12-13T09:00:00.000Z', updatedAt: '2026-12-13T10:00:00.000Z', syncedAt: '2026-12-13T10:05:00.000Z' },
	{ id: 'task-2', title: 'Check tablet layout', status: 'running', project: 'Example Project', assignedAgent: 'Alex Rivera', assignedAt: '2026-12-13T11:00:00.000Z', updatedAt: '2026-12-13T12:00:00.000Z', syncedAt: '2026-12-13T12:05:00.000Z' }
];

export const SETTINGS_POPULATED_SAMPLE = {
	session: { configured: true, clientId: 'hub-client', actor: { id: 'user-1', name: 'Sam Example', email: 'sam@example.com', role: 'owner' } },
	devices: [{ id: 'device-1', name: 'Studio Mac', lastSeenAt: '2026-12-13T09:00:00.000Z' }],
	computers: [{ hostId: 'host-1', name: 'Studio Mac', online: true }],
	quota: [{ id: 'quota-claude-example', provider: 'Claude', plan: 'Max', account: 'Sam Example', readAt: '2026-12-13T09:00:00.000Z', limits: [{ label: 'Session', remainingPercent: 71, resetAt: '2026-12-13T14:00:00.000Z' }], history: [], agents: [] }],
	projects: [{ id: 'project-1', name: 'Example Project', role: 'owner', collaborationCommit: 'abc1234', sourceRepository: 'example/repo', createdAt: '2026-12-01T09:00:00.000Z', ownerId: 'owner-1' }]
};

function taskExtraStates(pop: StateLike, pageComp: string): StateLike[] {
	const fp = pop.fixtureProps!;
	return [
		{ name: 'blocked', when: 'Route opens /tasks?status=blocked (initialStatus="blocked") with both blocked and running tasks present', shows: 'Status filter Blocked active; renders only the blocked TaskCard ("Restore workspace bridge") and hides running tasks; empty blocked filter shows "No blocked tasks"', fixtureProps: { ...fp, [pageComp]: { ...fp[pageComp], initialStatus: 'blocked' } } },
		{ name: 'filterBlocked', when: 'Starting at All, user clicks Blocked filter button (button#pg-filter-blocked)', shows: 'Blocked button has aria-pressed="true"; only the blocked TaskCard ("Restore workspace bridge") is shown', fixtureProps: fp, reach: { clicks: [{ selector: 'button#pg-filter-blocked' }] } } as StateLike,
		{ name: 'filterAll', when: 'Starting at All, user clicks Blocked and then clicks All filter button (button#pg-filter-all)', shows: 'All button has aria-pressed="true"; both blocked and running TaskCards are shown', fixtureProps: fp, reach: { clicks: [{ selector: 'button#pg-filter-blocked' }, { selector: 'button#pg-filter-all' }] } } as StateLike,
		{ name: 'filterDone', when: 'Starting at All, user clicks Done filter button (button#pg-filter-done) when no tasks are done', shows: 'Done button has aria-pressed="true"; shows "No done tasks" with no TaskCards', fixtureProps: fp, reach: { clicks: [{ selector: 'button#pg-filter-done' }] } } as StateLike
	];
}

export function appendExtraTargetStates(states: StateLike[], target: string, pageComp?: string): boolean {
	let changed = false;
	if (target === 'HubTasksPage' && pageComp) {
		const pop = states.find((s) => s.name === 'populated');
		if (pop?.fixtureProps?.[pageComp]) {
			for (const cs of taskExtraStates(pop, pageComp)) {
				if (!states.some((s) => s.name === cs.name)) { changed = true; states.push(cs); }
			}
		}
	}
	if (target === 'ChiefOfStaffWidget') {
		const pop = states.find((s) => s.name === 'populated' && !s.notApplicable && s.fixtureProps);
		if (pop?.fixtureProps && !states.some((s) => s.name === 'escapeCloses')) {
			changed = true;
			states.push({
				name: 'escapeCloses',
				when: 'User presses Escape inside the open Chief of Staff chat dialog',
				shows: 'Pressing Escape closes the Chief of Staff chat (calls close() once) and returns focus to the button that opened it',
				fixtureProps: pop.fixtureProps,
				reach: { clicks: [{ selector: 'textarea.cos-composer-input', press: 'Escape' }], actions: [{ prop: 'close', outcome: 'resolves', expectedCalls: 1 }] }
			} as StateLike);
		}
	}
	if (/^(?:Hub)?NeedsYouAnswer(?:Page)?$/i.test(target)) {
		const pop = states.find((s) => s.name === 'populated' && !s.notApplicable && s.fixtureProps);
		const pKey = pageComp && pop?.fixtureProps?.[pageComp] ? pageComp : pop?.fixtureProps ? Object.keys(pop.fixtureProps).find((k) => k.endsWith('/HubNeedsYouAnswerPage.svelte')) : undefined;
		if (pop?.fixtureProps && pKey && !states.some((s) => s.name === 'sampleSent')) {
			changed = true;
			states.push({ name: 'sampleSent', when: 'sampleMode is true, user selects an option, clicks Submit answer and confirms', shows: 'Visible notice "Sample mode: nothing was sent." plus link back to /needs-you, 0 submitAnswer calls, never "Answer sent"', fixtureProps: { ...pop.fixtureProps, [pKey]: { ...(pop.fixtureProps[pKey] ?? {}), sampleMode: true } }, reach: { clicks: [{ selector: '[role="radio"]', nth: 0 }, { selector: 'button#pg-submit-answer' }, { selector: 'button[data-action="confirmSubmit"]' }], action: { prop: 'submitAnswer', outcome: 'resolves' }, expectedActionCalls: 0 } } as StateLike);
		}
	}
	return changed;
}
