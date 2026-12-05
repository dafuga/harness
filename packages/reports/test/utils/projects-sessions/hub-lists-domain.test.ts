// @harness-uid u_hl52testbc
import { expect, test } from 'vitest';
import { HubListPermissionError } from '$reports/lib/projects-sessions/hub-home/HubListPermissionError';
import * as P from '$reports/lib/projects-sessions/hub-home/hubLists';
import type * as T from '$reports/lib/projects-sessions/hub-home/hubLists.types';
import { createHubListsActions } from '$reports/lib/projects-sessions/hub-home/hubListsActions';
import { applyHubListAction } from '$reports/lib/projects-sessions/hub-home/hubListsReducer';

const NOW = '2026-11-30T10:00:00.000Z';
const NOW_MS = Date.parse(NOW);
const you: T.HubListActorRef = { kind: 'owner', id: 'owner-1', name: 'You' };
const act = (s: T.HubListsSnapshot, a: T.HubListAction, nowIso = NOW) =>
	applyHubListAction(s, a, { nowIso, ownerId: 'owner-1' });
const snap = (lists: T.HubList[] = []): T.HubListsSnapshot => ({
	mock: true,
	revision: 0,
	nowIso: NOW,
	lists,
	receipts: []
});

function mkList(
	id: string,
	over: Partial<T.HubList> & { counts?: [number, number] } = {}
): T.HubList {
	const [done, total] = over.counts ?? [0, 2];
	const items: T.HubListItem[] = Array.from({ length: total }, (_, i) => ({
		id: `item-${i}`,
		text: `Item ${i + 1}`,
		done: i < done,
		order: i,
		createdAt: NOW,
		createdBy: you,
		doneAt: i < done ? NOW : null,
		doneBy: i < done ? you : null
	}));
	const created = applyHubListAction(
		snap(),
		{
			action: 'create-list',
			name: id,
			area: 'personal',
			showOnHome: false,
			due: null,
			allowedAgentIds: ['family']
		},
		{ nowIso: NOW, ownerId: 'owner-1', idFactory: () => id }
	);
	return { ...created.lists[0], items, lastChangeText: 'Changed today 10:00', ...over };
}

test('sorting-home-recent-alldone: On Home first, updatedAt desc, all-done last', () => {
	const lists = [
		mkList('h2', { showOnHome: true, homeOrder: 2 }),
		mkList('old', { updatedAt: '2026-11-28T09:00:00Z' }),
		mkList('doneH', { showOnHome: true, homeOrder: 0, counts: [2, 2], allDoneAt: NOW }),
		mkList('new', { updatedAt: '2026-11-30T09:00:00Z' }),
		mkList('h1', { showOnHome: true, homeOrder: 1 }),
		mkList('del', { deletedAt: NOW })
	];
	const got = P.sortListsForDisplay(lists).map((l) => l.id);
	expect(got).toEqual(['h1', 'h2', 'new', 'old', 'doneH']);
});

test('scope-summary-and-filtering: summarizes counts with singular/plural grammar', () => {
	const rows: [string, T.HubListArea, boolean, number, number][] = [
		['g', 'personal', true, 5, 12],
		['a', 'work', true, 7, 9],
		['d', 'work', true, 3, 4],
		['p', 'personal', true, 3, 18],
		['h', 'personal', false, 2, 7],
		['b', 'work', false, 2, 14],
		['gi', 'personal', false, 0, 6],
		['bo', 'personal', false, 4, 11],
		['ce', 'work', false, 9, 9]
	];
	const nine = rows.map(([id, area, showOnHome, d, t], i) =>
		mkList(id, { area, showOnHome, homeOrder: i + 1, counts: [d, t] })
	);
	expect(P.summarizeListsForScope(nine, 'both').label).toBe('9 lists · 4 on Home · 55 items left');
	const per = P.summarizeListsForScope(nine, 'personal').label;
	expect(per).toBe('5 lists · 2 on Home · 40 items left');
	const one = P.summarizeListsForScope([mkList('o', { showOnHome: true, counts: [1, 2] })], 'both');
	expect(one.label).toBe('1 list · 1 on Home · 1 item left');
	expect(P.computeListProgress(mkList('e', { counts: [0, 0] })).label).toBe('No items yet');
	expect(P.computeListProgress(nine[8]).label).toBe('All 9 done');
});

test('home-visibility-end-of-day: keeps all-done tracked list until end of Lisbon day', () => {
	const tracked = mkList('t', { showOnHome: true, homeOrder: 1, counts: [1, 1], allDoneAt: NOW });
	expect(P.selectHomeLists([tracked], 'both', Date.parse('2026-11-30T22:00:00Z'))).toHaveLength(1);
	expect(P.selectHomeLists([tracked], 'both', Date.parse('2026-12-01T00:05:00Z'))).toHaveLength(0);
	const reopened = act(
		snap([tracked]),
		{ action: 'add-items', listId: 't', texts: ['Milk'] },
		'2026-12-01T00:10:00Z'
	);
	expect(
		P.selectHomeLists(reopened.lists, 'both', Date.parse('2026-12-01T00:10:00Z'))
	).toHaveLength(1);
});

test('reminders-projection-snooze-and-due-now: projects entries, honors snooze, neutral Due now', () => {
	const due: T.HubListDue = {
		dueAt: '2026-11-30T09:00:00.000Z',
		reminder: 'at-due',
		reminderAt: '2026-11-30T09:00:00.000Z'
	};
	const groc = mkList('groceries', { name: 'Groceries', counts: [5, 12], due });
	const doneL = mkList('done', { counts: [1, 1], due });
	const entries = P.projectListsToCalendarEntries([groc, doneL], NOW_MS);
	expect(entries).toHaveLength(1);
	expect(entries[0]).toMatchObject({
		id: 'list-due-groceries',
		title: 'Groceries · 7 left',
		kind: 'reminder',
		context: 'List'
	});
	expect(P.formatListDueChip(groc, NOW_MS)).toEqual({ label: 'Due now', tone: 'now' });
	expect(P.countDueLists([groc, doneL], NOW_MS)).toBe(1);
	const snoozed = mkList('g', {
		counts: [5, 12],
		due: { ...due, snoozedUntil: '2026-11-30T18:00:00.000Z' }
	});
	expect(P.countDueLists([snoozed], NOW_MS)).toBe(0);
	expect(P.formatListDueChip(snoozed, NOW_MS)).toEqual({ label: 'Today 18:00', tone: 'today' });
	expect(
		P.formatListDueChip(
			mkList('f', { counts: [0, 1], due: { ...due, dueAt: '2026-12-05T10:00:00.000Z' } }),
			NOW_MS
		)
	).toEqual({ label: 'Sat 5 Dec', tone: 'neutral' });
	expect(P.computeReminderAt('2026-12-05T10:00:00.000Z', 'evening-before')).toBe(
		'2026-12-04T18:00:00.000Z'
	);
	expect(P.computeReminderAt('2026-12-05T10:00:00.000Z', 'none')).toBeNull();
});

test('multiline-paste-and-link-tokenization: splits lines and links only http/https', () => {
	expect(P.parsePastedItemLines('  Milk\r\n\nEggs  \nBread')).toEqual(['Milk', 'Eggs', 'Bread']);
	const raw = 'Buy https://example.com/a and javascript:alert(1)';
	const segs = P.tokenizeItemText(raw);
	expect(segs.filter((x) => x.kind === 'link')).toEqual([
		{ kind: 'link', text: 'https://example.com/a', href: 'https://example.com/a' }
	]);
	expect(segs.map((x) => x.text).join('')).toBe(raw);
	expect(P.HUB_LISTS_PATH).toBe('/api/hub-lists');
});

test('crud-reorder-tick-delete-undo: supports owner CRUD, reorder, done order, and undo', async () => {
	let s = snap();
	const actions = createHubListsActions(async (a) => (s = act(s, a)));
	const input = {
		name: 'Trip',
		area: 'personal' as const,
		showOnHome: false,
		due: null,
		allowedAgentIds: []
	};
	await actions.createList(input);
	const id = s.lists[0].id;
	expect(s.lists[0].members[0]).toMatchObject({ actorId: 'owner-1', role: 'owner' });
	expect(s.lists[0].lastChangeText).toBe('Add the first item');
	await actions.addItems(id, ['One', 'Two']);
	const [i0, i1] = s.lists[0].items;
	await actions.editItem(id, i0.id, 'One edited');
	await actions.reorderItem(id, i1.id, 0);
	expect(s.lists[0].items.map((i) => i.id)).toEqual([i1.id, i0.id]);
	await actions.toggleItem(id, i1.id);
	s = act(s, { action: 'toggle-item', listId: id, itemId: i0.id }, '2026-11-30T11:00:00.000Z');
	expect(s.lists[0].allDoneAt).toBe('2026-11-30T11:00:00.000Z');
	expect(s.lists[0].items.filter((i) => i.done).map((i) => i.id)).toEqual([i0.id, i1.id]);
	await actions.toggleItem(id, i0.id, false);
	expect(s.lists[0].allDoneAt).toBeNull();
	const done = s.lists[0].items.filter((i) => i.done);
	await actions.clearDone(id);
	await actions.restoreDone(id, done);
	await actions.deleteItem(id, i0.id);
	await actions.restoreItem(id, i0);
	await actions.deleteList(id);
	await actions.restoreList(s.lists[0]);
	expect(s.lists[0].deletedAt).toBeNull();
});

test('agent-permissions-visibility-and-undo-receipt: enforces visibility, perms, and Undo', () => {
	const fam = { agentId: 'family', agentName: 'Family' };
	const l1 = mkList('l1', { allowedAgentIds: ['family'], counts: [0, 1] });
	const l2 = mkList('l2', { allowedAgentIds: ['atlas'], counts: [0, 1] });
	expect(P.selectListsForAgent([l1, l2], 'family').map((l) => l.id)).toEqual(['l1']);
	const p = (id: string, text: string) => ({
		action: 'agent-add-items' as const,
		listId: id,
		...fam,
		texts: [text]
	});
	let s = act(snap([l1, l2]), p('l1', 'Oat milk'));
	expect(P.countNewAgentItems(s.lists[0])).toBe(1);
	expect(() => act(s, p('l2', 'X'))).toThrow(HubListPermissionError);
	s = act(s, { action: 'mark-seen', listId: 'l1' });
	expect(P.countNewAgentItems(s.lists[0])).toBe(0);
	s = act(s, { action: 'agent-tick-item', listId: 'l1', itemId: 'item-0', ...fam });
	s = act(s, {
		action: 'agent-create-list',
		name: 'Visit',
		area: 'personal',
		...fam,
		texts: ['Passport']
	});
	expect(s.lists[2].showOnHome).toBe(false);
	for (const r of s.receipts) s = act(s, { action: 'undo-agent-receipt', receiptId: r.id });
	expect(s.receipts.every((r) => r.undone)).toBe(true);
	expect(s.lists).toHaveLength(2);
	expect(s.lists[0].items.every((i) => !i.done)).toBe(true);
});
