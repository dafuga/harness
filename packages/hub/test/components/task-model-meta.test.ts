import { render } from 'svelte/server';
import { expect, test } from 'vitest';
import { executeFormatTaskRows } from '../../../../output/built-factories/TasksFactory/steps/format-task-rows/format-task-rows';
import TaskDetailPane from '../../src/built/components/tasks-duet/TaskDetailPane.svelte';
import TaskRow from '../../src/built/components/tasks-duet/TaskRow.svelte';
import {
	formatTaskModelMeta,
	formatTaskModelName
} from '../../src/built/components/tasks-duet/taskModelMeta';
import { builtTasksDuetView } from '../../src/components/projects-sessions/builtTasksDuetView';

test('formatTaskModelName and formatTaskModelMeta format running and planned models cleanly', () => {
	expect(formatTaskModelName('gemini-4-neon-medium')).toBe('Gemini Neon');
	expect(formatTaskModelName('gpt-6.3-astra')).toBe('Astra');
	expect(formatTaskModelName('claude-opus-5-5:high')).toBe('Opus 5.5');
	expect(formatTaskModelName('muse-ember-1.1')).toBe('Ember 1.1');
	expect(formatTaskModelMeta('gemini-4-neon-medium', 'running')).toBe('Gemini Neon · running');
	expect(formatTaskModelMeta('gpt-6.3-astra', 'planned')).toBe('Astra · planned');
	expect(formatTaskModelMeta(null, 'planned')).toBeUndefined();
});

const BASE_RUN = {
	agent: 'Builder',
	machine: 'mac',
	source: 'tracker' as const,
	recurring: false,
	paused: false
};

test('builtTasksDuetView resolves active running model and planned board model onto task cards', () => {
	const items = builtTasksDuetView({
		openAsks: [],
		pastDue: [
			{
				...BASE_RUN,
				id: 'run-1',
				title: 'Rebuild search index',
				at: '2026-12-19T04:00:00Z',
				state: 'running',
				reason: 'Indexing routes'
			},
			{
				...BASE_RUN,
				id: 'todo-1',
				title: 'Audit mobile shell',
				at: '2026-12-19T03:00:00Z',
				state: 'queued',
				reason: 'Queued'
			}
		],
		schedule: [],
		agents: [
			{
				id: 'a1',
				name: 'Builder',
				state: 'working',
				sessions: 1,
				tasks: [{ itemId: 'run-1', title: 'Rebuild search index', machine: 'mac' }],
				subAgents: { sessions: 0, tasks: [] },
				itemId: 'run-1',
				task: 'Rebuild search index',
				machine: 'mac',
				model: 'gemini-4-neon-medium',
				since: '2026-12-19T04:00:00Z',
				question: null,
				messages: []
			}
		],
		boardCards: [{ itemId: 'todo-1', model: 'gpt-6.3-astra', state: 'queued' }],
		now: Date.parse('2026-12-19T04:05:00Z')
	});

	expect(items.find((item) => item.id === 'run-1')).toMatchObject({
		modelLabel: 'Gemini Neon · running',
		canDone: false
	});
	expect(items.find((item) => item.id === 'todo-1')).toMatchObject({
		modelLabel: 'Astra · planned',
		canDone: false
	});
});

test('TaskRow and TaskDetailPane render modelLabel in meta line and hide Done on To do cards', () => {
	const task = {
		id: 'todo-1',
		title: 'Audit mobile shell',
		summary: 'Verify Capacitor wrapper routes.',
		scope: 'work' as const,
		section: 'important' as const,
		state: 'waiting' as const,
		stateLabel: 'To do',
		modelLabel: 'Astra · planned',
		canDone: false,
		nextStep: 'Queued for next slot',
		timeLabel: '5m',
		updatedLabel: 'Updated 5m ago'
	};
	const rowHtml = render(TaskRow, { props: { task, onDone: () => {} } }).body;
	expect(rowHtml).toContain('Astra · planned');
	expect(rowHtml).not.toContain('duet-done-btn');

	const detailHtml = render(TaskDetailPane, { props: { task, onDone: () => {} } }).body;
	expect(detailHtml).toContain('Astra · planned');
	expect(detailHtml).not.toContain('✓ Done');
	const panel = render(TaskDetailPane, {
		props: { task, panel: true, onBack: () => {}, onNext: () => {}, canNext: true }
	}).body;
	expect(panel).toContain('data-panel-kind="task"');
	expect(panel).toContain('aria-label="Back to tasks"');
	expect(panel).toContain('aria-label="Close"');
	expect(panel).toContain('aria-label="Next task"');
	expect(panel).toContain('Astra · planned');
	expect(panel).not.toContain('Reply to task');
});

test('TasksFactory format-task-rows step emits modelLabel for running and planned tasks', async () => {
	const result = await executeFormatTaskRows({
		sections: [
			{
				id: 'important',
				title: 'Important',
				tasks: [
					{ id: 't1', title: 'Run checks', status: 'working', activeModel: 'Gemini Neon' },
					{ id: 't2', title: 'Queue polish', status: 'todo', plannedModel: 'Astra' }
				]
			}
		]
	});
	const rows = result['formatted-rows'] as Array<{
		id: string;
		modelLabel?: string;
		showDone: boolean;
	}>;
	expect(rows[0]).toMatchObject({ id: 't1', modelLabel: 'Gemini Neon · running', showDone: false });
	expect(rows[1]).toMatchObject({ id: 't2', modelLabel: 'Astra · planned', showDone: false });
});

test('a declined or failed task send keeps the draft and a late receipt cannot clear newer text', async () => {
	const { sendTaskDraft } =
		await import('../../src/built/components/tasks-duet/TaskBottomInput.svelte');
	const draft = { text: '  check this  ', pending: false };
	await sendTaskDraft(draft, async () => false);
	expect(draft.text).toBe('  check this  ');
	await sendTaskDraft(draft, async () => {
		throw new Error('Offline');
	});
	expect(draft.text).toBe('  check this  ');
	const pending = sendTaskDraft(draft, async (text) => text === 'check this');
	expect(draft.pending).toBe(true);
	let duplicate = false;
	await sendTaskDraft(draft, () => {
		duplicate = true;
	});
	expect(duplicate).toBe(false);
	await pending;
	const late = sendTaskDraft(Object.assign(draft, { text: 'first' }), async () => true);
	draft.text = 'second';
	await late;
	expect(draft.text).toBe('second');
	await sendTaskDraft(draft, async () => true);
	expect(draft).toEqual({ text: '', pending: false });
});

test('an open question takes precedence over the model’s run state', () => {
	const ask = {
		itemId: 'first',
		agentId: 'builder',
		agentName: 'Builder',
		title: 'Pick a layout',
		question: 'Which layout?',
		options: [],
		since: '2026-12-19T04:00:00Z'
	};
	const tasks = builtTasksDuetView({
		openAsks: [ask, { ...ask, itemId: 'second' }, { ...ask, itemId: 'unknown' }],
		pastDue: [],
		schedule: [],
		boardCards: [
			{ itemId: 'first', model: 'gpt-6.3-astra', state: 'running' },
			{ itemId: 'second', model: 'claude-opus-5-5', state: 'queued' }
		],
		now: Date.parse('2026-12-19T04:05:00Z')
	});
	expect(tasks.map((task) => task.modelLabel)).toEqual([
		'Astra · needs you',
		'Opus 5.5 · needs you',
		undefined
	]);
	expect(tasks[2].stateLabel).toBe('Needs input');
	const design = { kind: 'design' as const, id: 'a'.repeat(64), title: 'Design', bytes: 0 };
	const plan = { ...design, kind: 'doc' as const };
	const review = { ...ask, question: 'Review the design (abcdef123456)?' };
	const rows = builtTasksDuetView({
		openAsks: [
			{ ...review, attachments: [design] },
			{ ...review, itemId: 'wrong', attachments: [plan] },
			{ ...ask, itemId: 'ordinary', attachments: [design] },
			{ ...review, itemId: 'missing' },
			{ ...ask, itemId: 'plan', question: 'Review the plan (abcdef123456)?', attachments: [plan] }
		],
		pastDue: [],
		schedule: [],
		now: Date.parse('2026-12-19T04:05:00Z')
	});
	expect(rows.filter((row) => row.actionLabel === 'Review').map((row) => row.id)).toEqual([
		'first',
		'plan'
	]);
});
