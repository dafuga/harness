export const taskPage = 'packages/hub/src/built/pages/HubTaskDetailPage.svelte';
export const statusCard = 'packages/hub/src/components/projects-sessions/TaskDetailStatus.svelte';

export const taskDomElements = [
	{ tag: 'a', selector: '.ny-back', label: 'Tasks', component: taskPage },
	{ tag: 'span', selector: '.ny-glyph--mark', field: 'mark', component: taskPage },
	{ tag: 'span', selector: '.ny-eyebrow', field: 'project', component: taskPage },
	{ tag: 'h1', selector: '#ny-title', field: 'title', component: taskPage },
	{ tag: 'span', selector: '.ny-status', field: 'status', component: taskPage },
	{ tag: 'span', selector: 'TaskDetailStatus.id', field: 'id', component: statusCard },
	{ tag: 'strong', selector: '.ny-task-facts > div > strong', field: 'agent', component: statusCard },
	{ tag: 'strong', selector: '.ny-task-start strong', field: 'started', component: statusCard },
	{ tag: 'h2', selector: '.ny-current-work h2', field: 'currentWork', component: statusCard },
	{ tag: 'p', selector: '.ny-latest-note p', field: 'latestNote', component: statusCard },
	{ tag: 'span', selector: 'TaskDetailStatus.chatAvailable', field: 'chatAvailable', component: statusCard },
	{ tag: 'button', selector: '.ny-open-chat', label: 'Open chat', component: statusCard }
];

export const taskBindings = [
	{ kind: 'action', selector: '.ny-back', label: 'Back to Tasks', component: taskPage, prop: 'onBack', factory: 'TaskDetailFactory', step: 'close-detail', port: 'onBack' },
	{ kind: 'field', selector: '.ny-glyph--mark', label: 'Project mark', component: taskPage, prop: 'mark', factory: 'TaskDetailFactory', step: 'present-card', port: 'mark' },
	{ kind: 'field', selector: '.ny-eyebrow', label: 'Project name', component: taskPage, prop: 'project', factory: 'TaskDetailFactory', step: 'read-card', port: 'project' },
	{ kind: 'field', selector: '#ny-title', label: 'Task title', component: taskPage, prop: 'title', factory: 'TaskDetailFactory', step: 'read-card', port: 'title' },
	{ kind: 'field', selector: '.ny-status', label: 'Status', component: taskPage, prop: 'status', factory: 'TaskDetailFactory', step: 'present-card', port: 'status' },
	{ kind: 'field', selector: 'TaskDetailStatus.id', label: 'Task identifier', component: statusCard, prop: 'id', factory: 'TaskDetailFactory', step: 'read-card', port: 'id' },
	{ kind: 'field', selector: '.ny-task-facts > div > strong', label: 'Assigned agent', component: statusCard, prop: 'agent', factory: 'TaskDetailFactory', step: 'read-card', port: 'agent' },
	{ kind: 'field', selector: '.ny-task-start strong', label: 'Started', component: statusCard, prop: 'started', factory: 'TaskDetailFactory', step: 'present-card', port: 'started' },
	{ kind: 'field', selector: '.ny-current-work h2', label: 'Current work', component: statusCard, prop: 'currentWork', factory: 'TaskDetailFactory', step: 'read-card', port: 'currentWork' },
	{ kind: 'field', selector: '.ny-latest-note p', label: 'Latest visible note', component: statusCard, prop: 'latestNote', factory: 'TaskDetailFactory', step: 'read-card', port: 'latestNote' },
	{ kind: 'field', selector: 'TaskDetailStatus.chatAvailable', label: 'Chat availability', component: statusCard, prop: 'chatAvailable', factory: 'TaskDetailFactory', step: 'resolve-chat', port: 'chatAvailable' },
	{ kind: 'action', selector: '.ny-open-chat', label: 'Open chat', component: statusCard, prop: 'onOpenChat', factory: 'TaskDetailFactory', step: 'open-chat', port: 'onOpenChat' }
];

export const taskStates = [
	...['loading', 'empty', 'error', 'populated', 'disabled', 'offline'].map((name) => ({
		name,
		when: `TaskDetail is ${name}`,
		shows: `Render ${name} state`
	})),
	{ name: 'pending approval', notApplicable: 'Approval belongs to Needs You.' }
];

export const taskResponsibilities = {
	page: {
		component: taskPage,
		owns: ['Selected task routing', 'Back navigation', 'Heading & status badge', 'Status card assembly'],
		navigation: [{ selector: '.ny-back', label: 'Back to Tasks', target: 'Tasks', kind: 'back' as const }],
		childComponents: [statusCard],
		approvalRequired: true
	},
	components: [
		{
			name: 'TaskDetailStatus',
			component: statusCard,
			decision: 'new' as const,
			inputs: ['id', 'agent', 'startedAt', 'currentWork', 'latestNote'],
			outputs: ['onOpenChat'],
			uiOnlyControls: [
				{ selector: '.ny-task-start strong', label: 'Started', prop: 'started', kind: 'formatting' as const, helperOrOwner: 'boardTime', rawInputs: ['id', 'startedAt'] }
			],
			states: ['loading', 'populated', 'error', 'offline'],
			approvalRequired: true
		}
	],
	factories: [
		{
			name: 'TaskReadFactory',
			purpose: 'Read task data snapshot across fields',
			status: 'proposed-split' as const,
			multipleUses: true,
			uses: ['HubTaskDetailPage', 'TaskDetailStatus'],
			steps: [{ id: 'read-task', role: 'Read task snapshot', inputs: ['selectedItemId'], outputs: ['project', 'title', 'id', 'agent', 'startedAt', 'currentWork', 'latestNote'] }],
			bindingRefs: [`${taskPage}.project`, `${taskPage}.title`, `${statusCard}.id`, `${statusCard}.agent`, `${statusCard}.started`, `${statusCard}.currentWork`, `${statusCard}.latestNote`],
			approvalRequired: true
		},
		{
			name: 'AgentChatFactory',
			purpose: 'Resolve chat target eligibility and open agent chat',
			status: 'proposed-split' as const,
			multipleUses: false,
			uses: ['TaskDetailStatus'],
			steps: [
				{ id: 'resolve-chat', role: 'Resolve eligibility', inputs: ['id', 'agent', 'offline'], outputs: ['chatAvailable'] },
				{ id: 'open-chat', role: 'Open chat overlay', inputs: ['onOpenChat'], outputs: ['openedTarget'] }
			],
			bindingRefs: [`${statusCard}.chatAvailable`, `${statusCard}.onOpenChat`],
			approvalRequired: true
		}
	],
	ownership: [
		{ selector: '.ny-back', label: 'Back to Tasks', component: taskPage, prop: 'onBack', category: 'ui-only-local-control' as const, reason: 'Page Back navigation' },
		{ selector: '.ny-glyph--mark', label: 'Project mark', component: taskPage, prop: 'mark', category: 'ui-only-local-control' as const, reason: 'Project mark icon' },
		{ selector: '.ny-eyebrow', label: 'Project name', component: taskPage, prop: 'project', category: 'verified-business' as const },
		{ selector: '#ny-title', label: 'Task title', component: taskPage, prop: 'title', category: 'verified-business' as const },
		{ selector: '.ny-status', label: 'Status', component: taskPage, prop: 'status', category: 'ui-only-local-control' as const, reason: 'Status badge presentation' },
		{ selector: '.ny-task-start strong', label: 'Started', component: statusCard, prop: 'started', category: 'ui-only-formatting' as const, formattingHelper: 'boardTime', rawInputs: ['id', 'startedAt'] },
		{ selector: 'TaskDetailStatus.id', label: 'Task identifier', component: statusCard, prop: 'id', category: 'verified-business' as const, nonvisual: true },
		{ selector: 'TaskDetailStatus.chatAvailable', label: 'Chat availability', component: statusCard, prop: 'chatAvailable', category: 'verified-business' as const, nonvisual: true },
		{ selector: '.ny-task-facts > div > strong', label: 'Assigned agent', component: statusCard, prop: 'agent', category: 'verified-business' as const },
		{ selector: '.ny-current-work h2', label: 'Current work', component: statusCard, prop: 'currentWork', category: 'verified-business' as const },
		{ selector: '.ny-latest-note p', label: 'Latest visible note', component: statusCard, prop: 'latestNote', category: 'verified-business' as const },
		{ selector: '.ny-open-chat', label: 'Open chat', component: statusCard, prop: 'onOpenChat', category: 'verified-business' as const }
	],
	approvals: []
};

export function simpleComponentResponsibilities(component: string, factory: string, step: string, states: Array<{ name: string }>) {
	return {
		page: { component, owns: ['Request card presentation and approval action'], navigation: [], childComponents: [], approvalRequired: false },
		components: [{ name: 'RequestCard', component, decision: 'new' as const, inputs: ['agent'], outputs: ['approve'], uiOnlyControls: [], states: states.map((s) => s.name), approvalRequired: true }],
		factories: [{ name: factory, purpose: 'Review and approve requests', status: 'verified' as const, multipleUses: false, uses: ['RequestCard'], steps: [{ id: step, role: 'Approve request', inputs: ['request'], outputs: ['requester'] }], bindingRefs: [`${component}.approve`, `${component}.agent`], approvalRequired: false }],
		ownership: [
			{ selector: '#approve', label: 'Approve request', component, prop: 'approve', category: 'verified-business' as const, factory, step, port: 'request' },
			{ selector: '#requester', label: 'Requester', component, prop: 'agent', category: 'verified-business' as const, factory, step, port: 'requester' }
		],
		approvals: []
	};
}
