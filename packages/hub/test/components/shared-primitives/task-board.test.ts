import { render } from 'svelte/server';
import { test, expect } from 'vitest';
import TaskBoard from '../../../src/components/shared-primitives/TaskBoard.svelte';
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

test('TaskBoard column chips show matching status dots, tabular counts and fall back to the first column', () => {
	const custom = [
		{ id: 'todo' as const, label: 'To do' as const, tone: '' as const, tasks: [] },
		{ id: 'done' as const, label: 'Done' as const, tone: 'ok' as const, tasks: [] }
	];
	const html = render(TaskBoard, {
		props: { columns: custom, onOpen: () => {} }
	}).body;
	expect(html).toMatch(/aria-label="Task columns"[\s\S]*?aria-pressed="true"[\s\S]*?To do/);
	expect(html).toMatch(/class="col cur[^"]*"[^>]*aria-label="To do"/);
	expect(html).toMatch(/class="dot ok[^"]*"[^>]*aria-hidden="true"/);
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
