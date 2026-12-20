import { render } from 'svelte/server';
import { test, expect } from 'vitest';
import TaskBoard, {
	TASK_WINDOW_MAX,
	computeTaskWindow
} from '../../../src/components/shared-primitives/TaskBoard.svelte';
import {
	filterTaskBoard,
	personalTaskSession,
	projectTaskBoard
} from '../../../src/lib/factories/TasksFactory';
test('TaskBoard renders its supplied data and controls', () => {
	const html = render(TaskBoard, {
		props: { columns: filterTaskBoard([], null, '').columns, onOpen: () => {} }
	}).body;
	for (const expected of [
		'Needs you',
		'To do',
		'In progress',
		'Waiting',
		'Paused',
		'Done',
		'Nothing needs you.'
	])
		expect(html).toContain(expected);
});
test('The shared feed excludes signed-in tasks even when Personal rows survive a scope change', async () => {
	const row = {
		id: '60750c76-9cd7-40db-bb94-752ebbe9c588',
		title: 'Synthetic private reminder',
		createdAt: '2026-12-20T08:00:00.000Z',
		done: false
	};
	const input = { openAsks: [], pastDue: [], schedule: null, now: 0 };
	const state = { answeredIds: [], doneIds: [], localReplies: {} };
	const snapshots = new Map<string, string>();
	const session = personalTaskSession(
		'personal',
		async () => ({ version: 1, status: 'ready', tasks: [row] }),
		(privateRows) => {
			for (const scope of ['personal', 'work', 'both'] as const) {
				const tasks = projectTaskBoard({ ...input, scope }, state, privateRows);
				const { columns } = filterTaskBoard(tasks, null, '');
				const html = render(TaskBoard, { props: { columns, onOpen: () => {} } }).body;
				snapshots.set(scope, JSON.stringify({ tasks, html }));
			}
		}
	);
	expect(await session?.load()).toBe(true);
	session?.close();
	expect(snapshots.get('personal')).toContain(row.title);
	expect(snapshots.get('personal')).toContain(row.id);
	for (const scope of ['work', 'both']) {
		expect(snapshots.get(scope)).not.toContain(row.title);
		expect(snapshots.get(scope)).not.toContain(row.id);
	}
});
test('TaskBoard phone column chips omit dots, keep tabular counts and fall back to the first column', () => {
	const custom = [
		{ id: 'todo' as const, label: 'To do' as const, tone: '' as const, tasks: [] },
		{ id: 'done' as const, label: 'Done' as const, tone: 'ok' as const, tasks: [] }
	];
	const html = render(TaskBoard, {
		props: { columns: custom, onOpen: () => {} }
	}).body;
	const chips = html.match(/aria-label="Task columns"[\s\S]*?<\/div>/)?.[0] ?? '';
	expect(chips).toMatch(/aria-pressed="true"[\s\S]*?To do/);
	expect(chips).not.toContain('class="dot');
	expect(html).toMatch(/class="col cur[^"]*"[^>]*aria-label="To do"/);
	expect(html).toContain('class="col-count');
});
test('TaskBoard renders Resume only on paused tasks when onResume is supplied', () => {
	const paused = {
		id: 'paused-task',
		project: 'Harness',
		scope: 'work' as const,
		title: 'Paused check',
		summary: 'Later',
		nextStep: '',
		timeLabel: '2m',
		updatedLabel: '2m',
		state: 'ready' as const,
		stateLabel: 'Paused',
		section: 'important' as const,
		paused: true
	};
	const columns = filterTaskBoard([paused], null, '').columns;
	expect(render(TaskBoard, { props: { columns, onOpen: () => {} } }).body).not.toContain(
		'>Resume<'
	);
	expect(
		render(TaskBoard, { props: { columns, onOpen: () => {}, onResume: () => {} } }).body
	).toContain('>Resume<');
});
function makeTodoTasks(count: number) {
	return Array.from({ length: count }, (_, index) => ({
		id: `todo-${index}`,
		project: 'garden-app',
		scope: 'work' as const,
		title: `Check sample bed ${index}`,
		summary: '',
		nextStep: '',
		timeLabel: '1h',
		updatedLabel: '1h',
		state: 'scheduled' as const,
		stateLabel: 'To do',
		section: 'important' as const
	}));
}
function countRenderedCards(html: string) {
	return (html.match(/data-part="TaskCard"/g) ?? []).length;
}
test('TaskBoard bounds a 1,202-card column while preserving its full count and list layout', () => {
	const columns = filterTaskBoard(makeTodoTasks(1202), null, '').columns;
	for (const layout of ['board', 'list'] as const) {
		const html = render(TaskBoard, { props: { columns, layout, onOpen: () => {} } }).body;
		const mounted = countRenderedCards(html);
		expect(mounted).toBeGreaterThan(0);
		expect(mounted).toBeLessThan(22);
		expect(html).toContain('>1202<');
		expect(html).toContain('tb-win');
		expect(html).toContain('--tb-bottom:');
		expect(html).toContain('Check sample bed 0');
	}
});
test('TaskBoard renders every card directly when a column has 18 tasks', () => {
	const columns = filterTaskBoard(makeTodoTasks(18), null, '').columns;
	const html = render(TaskBoard, { props: { columns, layout: 'board', onOpen: () => {} } }).body;
	expect(countRenderedCards(html)).toBe(18);
	expect(html).toContain('>18<');
	expect(html).not.toContain('tb-win');
	expect(html).toContain('Check sample bed 17');
});

test('TaskBoard clears cards cleanly when a 1,202-card column filters to no matches', () => {
	const columns = filterTaskBoard(makeTodoTasks(1202), null, 'no synthetic work matches').columns;
	const html = render(TaskBoard, {
		props: { columns, query: 'no synthetic work matches', onOpen: () => {} }
	}).body;
	expect(countRenderedCards(html)).toBe(0);
	expect(html).toContain('No match.');
	expect(html).not.toContain('tb-win');
});

test('TaskBoard keeps a selected task id intact on an initial bounded window', () => {
	const columns = filterTaskBoard(makeTodoTasks(1202), null, '').columns;
	const html = render(TaskBoard, {
		props: { columns, selectedId: 'todo-2', onOpen: () => {} }
	}).body;
	expect(countRenderedCards(html)).toBeLessThan(22);
	expect(html).toMatch(/class="tc sel[^"]*"[^>]*data-task-id="todo-2"/);
});

test('computeTaskWindow keeps variable heights, bottom reach and huge viewports bounded', () => {
	const tasks = makeTodoTasks(1202);
	const heights: Record<string, number> = { 'todo-0': 160, 'todo-1201': 180 };
	const top = computeTaskWindow(tasks, heights, { top: 0, height: 700 });
	expect(top.start).toBe(0);
	expect(top.end - top.start).toBeLessThan(22);
	expect(top.style).toMatch(/^--tb-top:0px;--tb-bottom:\d+px$/);
	const mid = computeTaskWindow(tasks, heights, { top: 60000, height: 700 });
	expect(mid.start).toBeGreaterThan(400);
	expect(mid.end - mid.start).toBeLessThanOrEqual(TASK_WINDOW_MAX);
	const huge = computeTaskWindow(tasks, heights, { top: 20000, height: 5000 });
	expect(huge.end - huge.start).toBe(TASK_WINDOW_MAX);
	const end = computeTaskWindow(tasks, heights, { top: 999999, height: 700 });
	expect(end.end).toBe(1202);
	expect(end.end - end.start).toBeLessThanOrEqual(TASK_WINDOW_MAX);
	expect(end.style).toMatch(/--tb-bottom:0px$/);
	const pinned = computeTaskWindow(tasks, heights, { top: 1000, height: 700, bottom: true });
	expect(pinned.end).toBe(1202);
	expect(pinned.style).toMatch(/--tb-bottom:0px$/);
	expect(computeTaskWindow(makeTodoTasks(18), {}, { top: 500, height: 700 }).style).toBeUndefined();
});
test('Personal task IDs are case insensitive and titles reject next-line separators', async () => {
	const row = {
		id: '60750c76-9cd7-40db-bb94-752ebbe9c588',
		title: 'Example',
		done: false,
		createdAt: '2026-12-20T08:00:00.000Z'
	};
	let calls = 0;
	const session = personalTaskSession(
		'personal',
		async () => {
			calls++;
			return { version: 1, status: 'ready', tasks: [row, { ...row, id: row.id.toUpperCase() }] };
		},
		() => {}
	)!;
	expect(await session.load()).toBe(false);
	expect(await session.create('first\u0085second')).toBe(false);
	expect(calls).toBe(1);
});
test('A confirmed ID collision allows a fresh retry without duplicating an ambiguous request', async () => {
	const ids: string[] = [];
	const session = personalTaskSession(
		'personal',
		async ({ id }) => {
			ids.push(String(id));
			const title = ids.length === 1 ? 'Unrelated' : 'Chosen';
			return {
				version: 1,
				status: 'ready',
				tasks: [
					{
						title,
						id: String(id).toUpperCase(),
						done: false,
						createdAt: '2026-12-20T08:00:00.000Z'
					}
				]
			};
		},
		() => {}
	)!;
	expect(await session.create('Chosen')).toBe(false);
	expect(await session.create('Chosen')).toBe(true);
	expect(ids[0]).not.toBe(ids[1]);
});
