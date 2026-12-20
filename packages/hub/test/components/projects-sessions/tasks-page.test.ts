import { render } from 'svelte/server';
import { test, expect, vi } from 'vitest';
import TasksPage from '../../../src/components/projects-sessions/TasksPage.svelte';
const taskData = {
	id: 'real-id',
	project: 'Harness',
	scope: 'work',
	title: 'Read & review',
	summary: 'Review',
	nextStep: '',
	timeLabel: '5m',
	updatedLabel: '5m',
	state: 'ready',
	stateLabel: 'Ready',
	section: 'important'
} as const;
test('TasksPage renders its supplied data and controls', () => {
	const html = render(TasksPage, { props: { tasks: [taskData] } }).body;
	for (const expected of ['Find a task', 'Harness', '1 open across 1 project', 'Read &amp; review'])
		expect(html).toContain(expected);
});

test('Tasks separates paused from waiting work, filters by project and searches notes', async () => {
	const { filterTaskBoard } = await import('../../../src/lib/factories/TasksFactory');
	const tasks = [
		taskData,
		{ ...taskData, id: 'p', project: 'Two', paused: true, summary: 'Later' },
		{ ...taskData, id: 'w', state: 'waiting' as const, stateLabel: 'Blocked' }
	];
	const all = filterTaskBoard(tasks, null, '');
	expect(all.columns.map((column) => column.tasks.length)).toEqual([1, 0, 0, 1, 1, 0]);
	expect(filterTaskBoard(tasks, 'Harness', 'later').rows).toEqual([]);
	expect(filterTaskBoard(tasks, 'Two', 'LATER').rows).toEqual([tasks[1]]);
	expect(filterTaskBoard([], 'Two', '').summary).toBe('0 open across 0 projects');
});

test('Undo is offered only with an available undo handler', () => {
	const props = { tasks: [], undoBanner: { taskId: 't', title: 'Finished' } };
	expect(render(TasksPage, { props }).body).not.toContain('>Undo<');
	const html = render(TasksPage, { props: { ...props, onUndoDone: () => {} } }).body;
	expect(html).toContain('data-harness-component="undo-message"');
	expect(html).toContain('Task completed');
	expect(html).toContain('>Undo<');
});

test('Undo expires at five seconds even if callbacks are delayed and cleans up on replacement', async () => {
	const { taskUndoWindow } = await import('../../../src/lib/factories/taskUndoWindow');
	vi.useFakeTimers();
	try {
		const offer = taskUndoWindow();
		const expire = vi.fn();
		const cancel = offer.expire(expire);
		vi.advanceTimersByTime(4999);
		expect(offer.active()).toBe(true);
		expect(expire).not.toHaveBeenCalled();
		cancel();
		const next = taskUndoWindow();
		next.expire(expire);
		vi.advanceTimersByTime(1);
		expect(offer.active()).toBe(false);
		expect(next.active()).toBe(true);
		expect(expire).not.toHaveBeenCalled();
		vi.advanceTimersByTime(4999);
		expect(expire).toHaveBeenCalledTimes(1);
		expect(next.active()).toBe(false);
	} finally {
		vi.useRealTimers();
	}
});

const home = vi.hoisted(() => vi.fn());
vi.mock('../../../src/components/projects-sessions/hubHomeSource.svelte', () => ({
	hubHomeSource: home
}));

test('only an empty unfiltered Tasks board with no linked computer offers the Mac download', () => {
	const props = { tasks: [] };
	const label = 'Connect a computer';
	for (const live of [null, { linked: 1 }, { linked: 0, unlisted: true }]) {
		home.mockReturnValueOnce({ home: { granted: true }, live });
		expect(render(TasksPage, { props }).body).not.toContain(label);
	}
	home.mockReturnValueOnce({ home: { granted: false }, live: { linked: 0 } });
	expect(render(TasksPage, { props }).body).not.toContain(label);
	const disconnected = { home: { granted: true }, live: { linked: 0 } };
	home.mockReturnValueOnce(disconnected);
	expect(render(TasksPage, { props: { tasks: [taskData] } }).body).not.toContain(label);
	home.mockReturnValueOnce(disconnected);
	expect(render(TasksPage, { props: { ...props, scope: 'personal' } }).body).not.toContain(label);
	home.mockReturnValueOnce(disconnected);
	const html = render(TasksPage, { props }).body;
	expect(html).toContain(label);
	expect(html).toContain('href="/downloads/Harness-mac-arm64.zip"');
});
