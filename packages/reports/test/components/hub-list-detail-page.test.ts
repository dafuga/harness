// @harness-uid u_hldetailtest1
import { render } from 'svelte/server';
import { afterEach, describe, expect, test, vi } from 'vitest';
import HubListDetailPage from '$reports/components/projects-sessions/hub-home/HubListDetailPage.svelte';
import * as H from '$reports/components/projects-sessions/hub-home/hubListDetailHelpers';
import type {
	HubList,
	HubListAgentOption,
	HubListItem
} from '$reports/lib/projects-sessions/hub-home/hubLists.types';

const NOW = Date.parse('2026-11-30T10:00:00.000Z');
const OWNER = { kind: 'owner' as const, id: 'me', name: 'Daniel' };
const AGENTS: HubListAgentOption[] = [
	{ id: 'family', name: 'Family', area: 'personal' },
	{ id: 'chores', name: 'Chores', area: 'personal' },
	{ id: 'atlas', name: 'Atlas', area: 'work' }
];

function item(id: string, text: string, order: number, doneAt: string | null = null): HubListItem {
	const done = doneAt !== null;
	return {
		id,
		text,
		done,
		order,
		createdAt: '2026-11-30T09:00:00Z',
		createdBy: OWNER,
		doneAt,
		doneBy: done ? OWNER : null
	};
}

const TODO = [
	'Oat milk',
	'Lemons',
	'Olive oil',
	'Coffee beans',
	'Dishwasher tablets',
	'Birthday card for Dad',
	'Candles for Saturday'
];
const DONE: Array<[string, string]> = [
	['Bread', '2026-11-30T08:00:00Z'],
	['Eggs', '2026-11-30T08:10:00Z'],
	['Tea', '2026-11-30T08:30:00Z'],
	['Rice', '2026-11-30T08:20:00Z'],
	['Salt', '2026-11-30T07:50:00Z']
];

function groceries(items: HubListItem[] = defaultItems()): HubList {
	return {
		id: 'groceries',
		name: 'Groceries',
		area: 'personal',
		ownerId: 'me',
		members: [],
		sharing: { mode: 'private', keyId: null, keyEpoch: 0, cipherSuite: null },
		showOnHome: true,
		homeOrder: 0,
		due: {
			dueAt: '2026-12-05T10:00:00.000Z',
			reminder: 'evening-before',
			reminderAt: '2026-12-04T18:00:00.000Z'
		},
		allowedAgentIds: ['family', 'chores'],
		items,
		createdAt: '2026-11-01T09:00:00Z',
		updatedAt: '2026-11-30T08:30:00Z',
		lastChangeText: 'last change 18:36 by Family',
		allDoneAt: null
	};
}

function defaultItems(): HubListItem[] {
	const todo = TODO.map((text, index) => item(`t${index}`, text, index));
	const done = DONE.map(([text, at], index) => item(`d${index}`, text, 10 + index, at));
	return [...todo, ...done];
}

const CALLBACKS =
	'onBack onEditList onDeleteList onAddItems onToggleItem onEditItem onReorderItem onDeleteItem onRestoreItem onClearDone onRestoreDone onToggleHome onOpenDueDialog onUpdateAgents'.split(
		' '
	);

function page(props: { list?: HubList; offline?: boolean }): string {
	// Every callback is a spy; the cast only widens the generated map back to the prop type.
	const callbacks = Object.fromEntries(CALLBACKS.map((name) => [name, vi.fn()])) as unknown as Omit<
		H.HubListDetailPageProps,
		'list' | 'agents' | 'nowMs'
	>;
	const list = props.list ?? groceries();
	return render(HubListDetailPage, {
		props: { list, agents: AGENTS, nowMs: NOW, ...callbacks, offline: props.offline ?? false }
	}).body;
}

function count(body: string, needle: string): number {
	return body.split(needle).length - 1;
}

afterEach(() => {
	vi.useRealTimers();
});

describe('HubListDetailPage markup', () => {
	test('detail-renders-sections-and-done-cap renders breadcrumb, add field, To do, Done capped to two, Tracking and Agents', () => {
		const body = page({});
		expect(body).toContain('Lists /');
		expect(body).toContain('Groceries');
		expect(body).toContain('Personal list · 12 items · 7 left');
		expect(body).toContain('Add an item');
		expect(count(body, 'data-done="false"')).toBe(7);
		expect(count(body, 'data-done="true"')).toBe(2);
		expect(body).toContain('Show 3 more');
		expect(body).toContain('Clear done');
		expect(body).toContain('role="switch"');
		expect(body).toContain('Sat 5 Dec, 10:00');
		expect(body).toContain('Family');
		expect(body).toContain('Chores');
		expect(body).toContain('Add an agent');
	});

	test('detail-delete-list-confirm-only-when-remaining offers Delete list and hides the confirmation until clicked', () => {
		const body = page({});
		expect(body).toContain('Delete list');
		expect(body).not.toContain('Delete anyway');
		expect(H.deleteNeedsConfirm(groceries().items)).toBe(true);
		const allDone = groceries(
			defaultItems().map((row) => ({
				...row,
				done: true,
				doneAt: row.doneAt ?? '2026-11-30T08:00:00Z'
			}))
		);
		expect(H.deleteNeedsConfirm(allDone.items)).toBe(false);
		expect(page({ list: allDone })).toContain('Delete list');
	});

	test('detail-offline-readonly shows the offline notice and disables mutating controls', () => {
		const body = page({ offline: true });
		expect(body).toContain('read-only until you reconnect');
		expect(body).toMatch(/<textarea[^>]*disabled/);
		expect(body).toMatch(/<button class="hd-btn" disabled/);
		expect(body).toMatch(/role="switch"[^>]*disabled/);
	});
});

describe('hubListDetailHelpers', () => {
	test('formats due times in Lisbon time and splits add text into items', () => {
		expect(H.formatDueLine('2026-12-05T10:00:00.000Z')).toBe('Sat 5 Dec, 10:00');
		expect(H.formatDueLine(null)).toBe('None');
		expect(H.itemsFromAddText('  Milk \n\n Eggs\r\n')).toEqual(['Milk', 'Eggs']);
	});

	test('shows the latest two Done rows and counts the rest', () => {
		const done = H.doneItems(groceries().items);
		expect(done.map((row) => row.text)).toEqual(['Tea', 'Rice', 'Eggs', 'Bread', 'Salt']);
		expect(H.visibleDoneItems(done, false).map((row) => row.text)).toEqual(['Tea', 'Rice']);
		expect(H.hiddenDoneCount(done, false)).toBe(3);
		expect(H.hiddenDoneCount(done, true)).toBe(0);
	});

	test('moves and drops rows only inside the To do list', () => {
		const active = H.activeItems(groceries().items);
		expect(H.moveTarget(active, 't0', 'up')).toBeNull();
		expect(H.moveTarget(active, 't1', 'up')).toBe(0);
		expect(H.moveTarget(active, 't6', 'down')).toBeNull();
		expect(H.dropTarget(active, 't0', 't2')).toBe(2);
		expect(H.dropTarget(active, 't2', 't2')).toBeNull();
		expect(H.dropTarget(active, null, 't2')).toBeNull();
	});

	test('adds and removes agents and lists the ones still available', () => {
		expect(H.nextAgentIds(['family'], 'chores', true)).toEqual(['family', 'chores']);
		expect(H.nextAgentIds(['family', 'chores'], 'family', false)).toEqual(['chores']);
		expect(H.availableAgents(AGENTS, ['family', 'chores']).map((agent) => agent.name)).toEqual([
			'Atlas'
		]);
		expect(H.agentInitials('Family')).toBe('FA');
	});
});

describe('hubListDetailHelpers timers', () => {
	test('settles a tick once, after its delay, and not when undone', () => {
		vi.useFakeTimers();
		const settle = vi.fn();
		const onChange = vi.fn();
		const queue = H.createTickQueue(settle, onChange);
		queue.schedule('a', 1000);
		queue.schedule('a', 1000);
		expect(onChange).toHaveBeenLastCalledWith(['a']);
		vi.advanceTimersByTime(999);
		expect(settle).not.toHaveBeenCalled();
		vi.advanceTimersByTime(1);
		expect(settle).toHaveBeenCalledOnce();
		expect(onChange).toHaveBeenLastCalledWith([]);
		queue.schedule('b', 1000);
		queue.cancel('b');
		vi.advanceTimersByTime(1000);
		expect(settle).toHaveBeenCalledOnce();
	});

	test('runs an Undo toast once and hides it after six seconds', () => {
		vi.useFakeTimers();
		const onChange = vi.fn();
		const undo = vi.fn();
		const toasts = H.createToastTimer(onChange, H.UNDO_TOAST_MS);
		toasts.show({ message: 'Deleted "Lemons"', undo });
		toasts.undo();
		expect(undo).toHaveBeenCalledOnce();
		expect(onChange).toHaveBeenLastCalledWith(null);
		toasts.show({ message: 'Cleared 5 done', undo });
		vi.advanceTimersByTime(H.UNDO_TOAST_MS);
		expect(onChange).toHaveBeenLastCalledWith(null);
	});
});
