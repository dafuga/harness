import { test, expect, vi } from 'vitest';
import {
	missingFactories,
	planUi,
	uiStates
} from '../src/commands/development-tooling/factory-command/uiWiringPlan';
import {
	bindUi,
	bindingModule
} from '../src/commands/development-tooling/factory-command/uiWiringBinding';
import { executeReadCard } from '../output/built-factories/TaskDetailFactory/steps/read-card/read-card';
import { executePresentCard } from '../output/built-factories/TaskDetailFactory/steps/present-card/present-card';
import { executeResolveChat } from '../output/built-factories/TaskDetailFactory/steps/resolve-chat/resolve-chat';
import { executeOpenChat } from '../output/built-factories/TaskDetailFactory/steps/open-chat/open-chat';
import { executeCloseDetail } from '../output/built-factories/TaskDetailFactory/steps/close-detail/close-detail';

const page = 'packages/hub/src/built/pages/HubTaskDetailPage.svelte';
const statusCard = 'packages/hub/src/components/projects-sessions/TaskDetailStatus.svelte';

const bindingSpecs: Array<
	[kind: 'action' | 'field', prop: string, label: string, comp: string, sel: string, step: string]
> = [
	['action', 'onBack', 'Back to Tasks', page, 'HubTaskDetailPage.onBack', 'close-detail'],
	[
		'action',
		'onOpenChat',
		'Open agent chat',
		statusCard,
		'TaskDetailStatus.onOpenChat',
		'open-chat'
	],
	['field', 'project', 'Project name', page, 'HubTaskDetailPage.project', 'read-card'],
	['field', 'mark', 'Project mark', page, 'HubTaskDetailPage.mark', 'present-card'],
	['field', 'title', 'Task title', page, 'HubTaskDetailPage.title', 'read-card'],
	['field', 'status', 'Status', page, 'HubTaskDetailPage.status', 'present-card'],
	['field', 'id', 'Task identifier', statusCard, 'TaskDetailStatus.id', 'read-card'],
	['field', 'agent', 'Assigned agent', statusCard, 'TaskDetailStatus.agent', 'read-card'],
	['field', 'started', 'Start time', statusCard, 'TaskDetailStatus.started', 'present-card'],
	['field', 'currentWork', 'Current work', statusCard, 'TaskDetailStatus.currentWork', 'read-card'],
	[
		'field',
		'latestNote',
		'Latest visible note',
		statusCard,
		'TaskDetailStatus.latestNote',
		'read-card'
	],
	[
		'field',
		'chatAvailable',
		'Chat availability',
		statusCard,
		'TaskDetailStatus.chatAvailable',
		'resolve-chat'
	]
];
const acceptedBindings = bindingSpecs.map(([kind, prop, label, component, selector, step]) => ({
	kind,
	prop,
	label,
	component,
	selector,
	factory: 'TaskDetailFactory',
	apiRequest: 'local only',
	step,
	port: prop
}));

const states = uiStates.map((name) =>
	name === 'pending approval'
		? { name, notApplicable: 'Approval belongs to Needs You.' }
		: { name, when: `TaskDetail ${name}`, shows: `Render ${name} state` }
);

const sampleCards = [
	{
		project: 'Harness',
		row: {
			itemId: 'a732d4',
			title: 'Review https://github.com/acme-org/demo-repo/pull/1902 now',
			state: 'blocked',
			status: 'in_progress',
			owner: 'Astra',
			now: 'Verifying wiring',
			startedAt: '2026-12-12T18:30:00.000Z'
		},
		notes: [
			{ at: '2026-12-12T19:00:00.000Z', text: 'Earlier note' },
			{ at: '2026-12-12T20:15:00.000Z', text: 'Newest authorized note' }
		]
	}
];

test('TaskDetail resolves 12 bindings through operation factories and local navigation', () => {
	const inventory = acceptedBindings.map((b) =>
		b.kind === 'action'
			? { selector: b.selector, action: b.label }
			: { selector: b.selector, field: b.prop }
	);
	const plan = planUi(process.cwd(), 'TaskDetail', inventory, {
		bindings: acceptedBindings,
		states
	});
	expect(plan.issues).toEqual([]);
	expect(missingFactories(plan)).toEqual([]);
	expect(plan.bindings).toHaveLength(12);
	for (const b of plan.bindings) {
		if (b.kind === 'route') {
			expect(b.route).toBe('/tasks');
			continue;
		}
		expect(b.definitionSha256).toMatch(/^[a-f0-9]{64}$/);
		expect(b.moduleSha256).toMatch(/^[a-f0-9]{64}$/);
	}
	const dispatch = vi.fn();
	const read = vi.fn((b) =>
		b.port === 'task' ? sampleCards[0][b.prop as keyof (typeof sampleCards)[0]] : b.port
	);
	const pageProps = bindUi(plan, page, { dispatch, read });
	expect(pageProps.project).toBe('Harness');
	expect(plan.bindings.find((b) => b.prop === 'onBack')).toMatchObject({
		kind: 'route',
		route: '/tasks'
	});
	expect(bindingModule(plan)).not.toContain('TaskDetailFactory');
	expect(bindingModule(plan)).toContain('OpenTaskChat');
	expect(bindingModule(plan)).toContain('ReadTaskDetail');
});

test('TaskDetailFactory read-card and present-card format Hub card fields and enforce authorization', async () => {
	const card = await executeReadCard({
		cards: sampleCards,
		selectedItemId: 'a732d4',
		authorized: true
	});
	expect(card).toMatchObject({
		project: 'Harness',
		title: 'Review github.com now',
		id: 'a732d4',
		agent: 'Astra',
		currentWork: 'Verifying wiring',
		latestNote: 'Newest authorized note'
	});
	await expect(
		executeReadCard({ cards: sampleCards, selectedItemId: 'a732d4', authorized: false })
	).rejects.toMatchObject({ code: 'TASK_NOT_FOUND' });

	const presented = await executePresentCard({
		project: card.project,
		state: card.state,
		rowStatus: card.rowStatus,
		startedAt: card.startedAt,
		now: Date.parse('2026-12-12T21:00:00.000Z')
	});
	expect(presented.mark).toBe('checkerboard');
	expect(presented.status).toBe('blocked');
	expect(presented.started).toMatch(/^\d{2}:\d{2}$/);

	const offlineNoDate = await executePresentCard({
		project: 'Fluora',
		state: 'offline',
		rowStatus: 'open',
		startedAt: ''
	});
	expect(offlineNoDate).toEqual({ mark: 'F', status: 'offline', started: '' });
});

test('TaskDetailFactory resolve-chat, open-chat and close-detail guard Chief and perform no writes', async () => {
	const chief = await executeResolveChat({
		id: 'a732d4',
		title: 'Task',
		agent: 'Chief of Staff',
		chatHandlerAvailable: true,
		offline: false
	});
	expect(chief).toEqual({ chatAvailable: false, chatTarget: null });

	const allowed = await executeResolveChat({
		id: 'a732d4',
		title: 'Task',
		agent: 'Astra',
		chatHandlerAvailable: true,
		offline: false
	});
	expect(allowed.chatAvailable).toBe(true);

	const openSpy = vi.fn();
	const opened = await executeOpenChat({
		onOpenChat: openSpy,
		id: 'a732d4',
		title: 'Task',
		chatAvailable: true,
		chatTarget: allowed.chatTarget
	});
	expect(opened.chatOpened).toBe(true);
	expect(openSpy).toHaveBeenCalledWith({ itemId: 'a732d4', title: 'Task' });

	await expect(
		executeOpenChat({ onOpenChat: openSpy, id: 'a732d4', title: 'Task', chatAvailable: false })
	).rejects.toMatchObject({ code: 'CHAT_UNAVAILABLE' });

	const backSpy = vi.fn();
	const closed = await executeCloseDetail({ onBack: backSpy, selectedBoard: 'Tasks' });
	expect(closed).toEqual({ selectedItemId: null, returnBoard: 'Tasks' });
	expect(backSpy).toHaveBeenCalledOnce();
});
