import { projectTaskBoard, resolveTaskDetail } from '../../../src/lib/factories/TasksFactory';
import { expect, test } from 'vitest';
import type { HomeBoardCard } from '$reports/lib/projects-sessions/hub-home/homeBoard.types';
import type { HomePastDue } from '$reports/lib/projects-sessions/hub-home/hubHome.types';
import { canShowTaskDone } from '../../../src/built/components/tasks-duet/duetTasks.types';
import { builtTasksDuetView } from '../../../src/components/projects-sessions/builtTasksDuetView';

const NOW = Date.parse('2026-12-18T12:00:00.000Z');

function pastDueItem(
	id: string,
	state: HomePastDue['state'],
	agent: string | null = 'harness'
): HomePastDue {
	return {
		id,
		title: `Task ${id}`,
		at: '2026-12-18T11:50:00.000Z',
		agent,
		machine: agent ? 'mac' : null,
		source: 'tracker',
		recurring: false,
		paused: false,
		state,
		reason: `${state} reason`
	};
}

function boardCard(
	id: string,
	column: HomeBoardCard['column'],
	overrides: Partial<HomeBoardCard['row']> = {},
	extra: Partial<HomeBoardCard> = {}
): HomeBoardCard {
	const stateMap = {
		progress: 'running',
		blocked: 'blocked',
		done: 'finished',
		todo: 'queued'
	} as const;
	const statusMap = {
		done: 'done',
		progress: 'in_progress',
		blocked: 'blocked',
		todo: 'open'
	} as const;
	return {
		column,
		project: 'harness',
		row: {
			key: `k-${id}`,
			itemId: id,
			title: `Board ${id}`,
			state: stateMap[column],
			outcome: null,
			status: statusMap[column],
			stage: null,
			now: `${column} status`,
			owner: 'harness',
			computer: 'Primary Mac',
			model: 'gemini-4-neon-medium',
			startedAt: '2026-12-18T11:30:00.000Z',
			updatedAt: '2026-12-18T11:55:00.000Z',
			...overrides
		},
		...extra
	};
}

test('builtTasksDuetView maps live asks, active pastDue, and scheduled runs in Duet priority order', () => {
	const tasks = builtTasksDuetView({
		now: NOW,
		openAsks: [
			{
				itemId: 'ask-1',
				agentId: 'harness',
				agentName: 'Harness',
				title: 'Approve Duet rollout',
				question: 'Ship on both mobile and desktop?',
				since: '2026-12-18T11:55:00.000Z',
				options: [{ label: 'Yes, both', effect: 'Enables mobile and desktop', recommended: true }]
			}
		],
		pastDue: [pastDueItem('run-1', 'running')],
		schedule: [
			{
				id: 'sched-1',
				title: 'Nightly check',
				at: '2026-12-18T14:00:00.000Z',
				agent: 'harness',
				machine: 'mac',
				source: 'tracker',
				recurring: true,
				paused: false
			}
		]
	});

	expect(tasks.map((t) => [t.id, t.section, t.state])).toEqual([
		['ask-1', 'important', 'needs-input'],
		['run-1', 'important', 'working'],
		['sched-1', 'scheduled', 'scheduled']
	]);
	expect(tasks[0].options?.[0]).toMatchObject({ label: 'Yes, both', recommended: true });
});

test('builtTasksDuetView enables Done only on user-actionable tasks', () => {
	const tasks = builtTasksDuetView({
		now: NOW,
		openAsks: [
			{
				itemId: 'ask-choices',
				agentId: 'harness',
				agentName: 'Harness',
				title: 'Pick deploy target',
				question: 'Deploy to staging?',
				since: '2026-12-18T11:55:00.000Z',
				options: [{ label: 'Yes', effect: 'Deploys', recommended: true }]
			},
			{
				itemId: 'ask-manual',
				agentId: 'harness',
				agentName: 'Harness',
				title: 'Confirm Apple sign-in',
				question: 'Tap approve in the app',
				since: '2026-12-18T11:56:00.000Z',
				options: []
			}
		],
		pastDue: [
			pastDueItem('in-progress', 'running'),
			pastDueItem('blocked-item', 'blocked'),
			pastDueItem('todo-queued', 'queued'),
			pastDueItem('agent-due', 'due', 'harness'),
			pastDueItem('daniel-due', 'due', 'Daniel')
		],
		schedule: []
	});

	const byId = new Map(tasks.map((t) => [t.id, t]));
	expect(tasks.filter((t) => canShowTaskDone(t)).map((t) => t.id)).toEqual([
		'ask-manual',
		'daniel-due'
	]);
	expect([
		byId.get('todo-queued')!.state,
		byId.get('blocked-item')!.state,
		byId.get('in-progress')!.state,
		byId.get('daniel-due')!.state
	]).toEqual(['waiting', 'waiting', 'working', 'ready']);
});

const SAMPLE_LIVE_BOARD = {
	readAt: '2026-12-18T11:59:00.000Z',
	projects: [],
	machines: [],
	hiddenRuns: 0,
	omittedRows: 0,
	board: {
		counts: [],
		cards: [
			boardCard(
				'run-card',
				'progress',
				{ model: 'gemini-4-neon-medium' },
				{ notes: [{ at: '2026-12-18T11:56:00.000Z', text: 'Wiring real data' }] }
			),
			boardCard('todo-agent', 'todo', { model: 'gpt-6.3-astra', owner: 'harness' }),
			boardCard('todo-daniel', 'todo', { model: null, owner: 'Daniel' }),
			boardCard('done-card', 'done', { model: 'gemini-4-neon-medium' })
		]
	}
};

test('builtTasksDuetView maps liveOverview.board.cards, notes, and plan steps', () => {
	const tasks = builtTasksDuetView({
		now: NOW,
		openAsks: [],
		pastDue: [],
		schedule: [],
		plans: [
			{
				id: 'run-card',
				title: 'Board run-card',
				project: 'harness',
				state: 'in-progress',
				updatedAt: '2026-12-18T11:55:00.000Z',
				total: 2,
				done: 1,
				steps: [
					{ id: 's1', title: 'Wire Duet layout', done: true },
					{ id: 's2', title: 'Verify live screenshots', done: false }
				]
			}
		],
		liveOverview: SAMPLE_LIVE_BOARD
	});

	const byId = new Map(tasks.map((t) => [t.id, t]));
	expect(byId.get('run-card')).toMatchObject({
		section: 'important',
		state: 'working',
		modelLabel: 'Gemini Neon · running',
		canDone: false
	});
	expect(byId.get('run-card')?.steps).toEqual([
		{ id: 's1', label: 'Wire Duet layout', status: 'done' },
		{ id: 's2', label: 'Verify live screenshots', status: 'current' }
	]);
	expect(byId.get('run-card')?.messages?.[0]).toMatchObject({ text: 'Wiring real data' });
	expect(byId.get('todo-agent')).toMatchObject({
		state: 'waiting',
		stateLabel: 'To do',
		modelLabel: 'Astra · planned',
		canDone: false
	});
	expect(byId.get('todo-daniel')).toMatchObject({ state: 'ready', canDone: true });
	expect(byId.get('done-card')).toMatchObject({
		section: 'resolved',
		state: 'done',
		canDone: false
	});
});

test('scope, acknowledged changes and selection use one task projection on phone and desktop', () => {
	const input = {
		openAsks: [],
		pastDue: [pastDueItem('first', 'running'), pastDueItem('second', 'running')],
		schedule: null,
		now: NOW
	};
	const state = { answeredIds: [], doneIds: ['first'], localReplies: {} };
	const tasks = projectTaskBoard(input, state);
	expect(tasks.map((task) => task.id)).toEqual(['second']);
	const selection = { tasks, selectedId: 'first', desktopSplit: true, scope: 'work' as const };
	expect(resolveTaskDetail(selection).selectedTask).toBe(tasks[0]);
	expect(resolveTaskDetail({ ...selection, desktopSplit: false }).selectedTask).toBeNull();
	expect(resolveTaskDetail({ ...selection, selectedId: 'second', scope: 'personal' })).toEqual({
		visibleTasks: [],
		selectedTask: null,
		selectedIndex: -1
	});
});
