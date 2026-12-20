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
