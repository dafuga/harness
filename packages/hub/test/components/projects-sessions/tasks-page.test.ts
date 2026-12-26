import { readFileSync } from 'node:fs';
import { render } from 'svelte/server';
import { test, expect, vi } from 'vitest';
import { personalTaskSession, taskColumn } from '../../../src/lib/factories/TasksFactory';
import TasksPage from '../../../src/components/projects-sessions/TasksPage.svelte';
const styles = readFileSync('src/components/shared-primitives/tasks.css', 'utf8');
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
	expect(html).toMatch(/class="find".*class="seg ics".*aria-label="Projects"/s);
	expect(html).toMatch(/class="project-filter"[^>]*aria-pressed="true"[^>]*>.*class="chip on"/s);
	expect(styles).toMatch(/\.head:has\(\.ics\) \.find\s*\{[^}]*flex:\s*1 1 16ch/);
	expect(styles).toMatch(
		/@container app \(max-width:340px\)[\s\S]*?\.head:has\(\.ics\) \.find\s*\{\s*order:\s*-1;\s*flex-basis:\s*100%/
	);
	expect(styles).toMatch(/\.head \.ics button\s*\{[^}]*min-width:\s*var\(--hx-space-44\)/);
	for (const expected of ['Find a task', 'Harness', '1 open across 1 project', 'Read &amp; review'])
		expect(html).toContain(expected);
});

test('an uncached Tasks board shows six decorative blocks only while busy', () => {
	home.mockReturnValueOnce({ home: null, snapshot: null });
	const pending = render(TasksPage, { props: { tasks: [] } }).body;
	expect(pending).toMatch(/class="tasks-loading"[^>]*aria-busy="true"/);
	expect(pending.match(/class="task-skeleton"[^>]*aria-hidden="true"/g)).toHaveLength(6);
	expect(pending).not.toContain('data-part="TaskBoard"');

	const filled = render(TasksPage, { props: { tasks: [taskData] } }).body;
	expect(filled).toContain('Read &amp; review');
	expect(filled).not.toMatch(/task-skeleton|aria-busy="true"/);
});

test('Tasks separates paused from waiting work, formats project names, filters and searches notes', async () => {
	const { filterTaskBoard } = await import('../../../src/lib/factories/TasksFactory');
	const tasks = [
		taskData,
		{ ...taskData, id: 'p', project: 'Two', paused: true, summary: 'Later' },
		{ ...taskData, id: 'w', project: 'harness', state: 'waiting' as const, stateLabel: 'Blocked' },
		{ ...taskData, id: 'e', project: 'elan', state: 'done' as const, stateLabel: 'Done' }
	];
	const all = filterTaskBoard(tasks, null, '');
	expect(all.projects).toEqual(['Harness', 'Two', 'Élan']);
	expect(all.columns.map((column) => column.tasks.length)).toEqual([1, 0, 0, 1, 1, 1]);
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

const row = {
	id: 'd8c00e69-ea42-42c1-941c-d964582f4920',
	title: 'Private errand',
	createdAt: '2026-12-20T08:15:00.000Z',
	done: false
};
const ready = { version: 1, status: 'ready', tasks: [row] };

test('Personal tasks never load in Work or All and ignore disconnected replies', async () => {
	const publish = vi.fn();
	const call = vi.fn().mockResolvedValue(ready);
	for (const scope of ['work', 'all'] as const)
		expect(personalTaskSession(scope, call, publish)).toBeNull();
	expect(personalTaskSession('personal', undefined, publish)).toBeNull();
	expect(call).not.toHaveBeenCalled();
	const session = personalTaskSession('personal', call, publish)!;
	const pending = session.load();
	session.close();
	await pending;
	expect(await session.create(row.title)).toBe(false);
	expect(call.mock.calls).toEqual([[{ version: 1, action: 'list' }]]);
	expect(publish).not.toHaveBeenCalled();
});

test('Personal creation validates titles, serializes requests and retries with the same UUID', async () => {
	const publish = vi.fn();
	const call = vi
		.fn()
		.mockResolvedValueOnce({ ...ready, tasks: [] })
		.mockRejectedValueOnce(new Error('offline'))
		.mockImplementation(async ({ id }) => ({ ...ready, tasks: [{ ...row, id }] }));
	const session = personalTaskSession('personal', call, publish)!;
	await session.load();
	for (const title of [' ', 'two\nlines', 'two\rlines', 'a'.repeat(301)])
		expect(await session.create(title)).toBe(false);
	const first = session.create('  Private errand ');
	expect(await session.create(row.title)).toBe(false);
	expect(await first).toBe(false);
	expect(await session.create(row.title)).toBe(true);
	const id = call.mock.calls[1][0].id;
	expect(id).toMatch(/^[0-9a-f-]{36}$/);
	const request = { version: 1, action: 'create', id, title: row.title };
	expect(call.mock.calls.slice(1)).toEqual([[request], [request]]);
	expect(publish.mock.calls.at(-1)?.[0]).toMatchObject([{ scope: 'personal', title: row.title }]);
});

test('Only current private rows can complete and reopen, and rejected reads clear the board', async () => {
	const publish = vi.fn();
	const call = vi
		.fn()
		.mockResolvedValueOnce(ready)
		.mockResolvedValueOnce({ ...ready, tasks: [{ ...row, done: true }] })
		.mockResolvedValueOnce(ready)
		.mockResolvedValueOnce({ version: 1, status: 'refused' })
		.mockResolvedValueOnce({ ...ready, tasks: [{ ...row, id: 'invalid' }] });
	const session = personalTaskSession('personal', call, publish)!;
	await session.load();
	const task = publish.mock.calls[0][0][0];
	expect(taskColumn(task)).toBe('todo');
	expect(taskColumn(taskData)).toBe('needs');
	expect(await session.change({ ...task }, 'complete')).toBe(false);
	expect(await session.change(task, 'complete')).toBe(true);
	const done = publish.mock.calls[1][0][0];
	expect(taskColumn(done)).toBe('done');
	expect(done).toMatchObject({ state: 'done', options: [{ id: 'reopen' }] });
	expect(await session.change(task, 'complete')).toBe(false);
	expect(await session.change(done, 'reopen')).toBe(true);
	expect(taskColumn(publish.mock.calls[2][0][0])).toBe('todo');
	expect(call.mock.calls.slice(1)).toEqual(
		['complete', 'reopen'].map((action) => [{ version: 1, action, id: row.id }])
	);
	for (let i = 0; i < 2; i++) {
		expect(await session.load()).toBe(false);
		expect(publish.mock.calls.at(-1)?.[0]).toEqual([]);
	}
});

test('TasksPage wires Resume only for paused tasks when onResume is provided and omits New task', () => {
	const paused = { ...taskData, id: 'paused-1', paused: true };
	const withoutResume = render(TasksPage, {
		props: { tasks: [taskData, paused], onAddTask: () => {} }
	}).body;
	expect(withoutResume).not.toContain('>Resume<');
	expect(withoutResume).not.toContain('placeholder="Add a task');
	expect(withoutResume).not.toContain('New task');
	expect(withoutResume).not.toContain('Cancel');
	expect(withoutResume).toContain('aria-label="Show work, personal or both"');
	expect(withoutResume).toContain('>All<');

	const work = render(TasksPage, {
		props: { tasks: [taskData, paused], scope: 'work' }
	}).body;
	expect(work).not.toContain('New task');
	expect(work).not.toContain('placeholder="Add a task');

	const withResume = render(TasksPage, {
		props: { tasks: [taskData, paused], onResume: () => {} }
	}).body;
	expect(withResume.match(/>Resume</g)).toHaveLength(1);
});

test('Connect a computer sits in tasks-actions outside the Projects filter group', () => {
	home.mockReturnValueOnce({ home: { granted: true }, live: { linked: 0 } });
	const html = render(TasksPage, { props: { tasks: [] } }).body;
	const projectsBlock = html.match(/<div[^>]*aria-label="Projects"[\s\S]*?<\/div>/)?.[0] ?? '';
	expect(projectsBlock).not.toContain('Connect a computer');
	expect(html).toContain('class="tasks-actions');
	expect(html).toContain('Connect a computer');
});
