// @harness-uid u_hl52itembc
import { HubListPermissionError } from './HubListPermissionError';
import { lisbonParts } from './hubCalendarModel';
import { computeListProgress } from './hubLists';
import type * as T from './hubLists.types';

export const fail = (code: HubListPermissionError['code'], msg: string): never => {
	throw new HubListPermissionError(code, msg);
};
export const findActiveList = (s: T.HubListsSnapshot, id: string): T.HubList =>
	s.lists.find((l) => l.id === id && !l.deletedAt) ?? fail('not-found', `List not found: ${id}`);
export const replaceList = (s: T.HubListsSnapshot, u: T.HubList): T.HubListsSnapshot => ({
	...s,
	lists: s.lists.map((l) => (l.id === u.id ? u : l))
});
export const formatChangedToday = (nowIso: string, items: readonly T.HubListItem[]): string =>
	items.length === 0
		? 'Add the first item'
		: `Changed today ${lisbonParts(Date.parse(nowIso)).time}`;

export function commitItems(
	s: T.HubListsSnapshot,
	list: T.HubList,
	items: readonly T.HubListItem[],
	ctx: T.ReduceContext & { changeText?: string }
): T.HubListsSnapshot {
	const todo = items.filter((i) => !i.done).sort((a, b) => a.order - b.order);
	const done = items
		.filter((i) => i.done)
		.sort((a, b) => Date.parse(b.doneAt ?? '') - Date.parse(a.doneAt ?? ''));
	const ordered = [...todo, ...done];
	const allDone = computeListProgress({ items: ordered }).allDone;
	return replaceList(s, {
		...list,
		items: ordered,
		updatedAt: ctx.nowIso,
		lastChangeText: ctx.changeText ?? formatChangedToday(ctx.nowIso, ordered),
		allDoneAt: allDone ? (list.allDoneAt ?? ctx.nowIso) : null
	});
}

function mapItems(
	s: T.HubListsSnapshot,
	id: string,
	c: T.ReduceContext,
	fn: (l: T.HubList) => T.HubListItem[]
): T.HubListsSnapshot {
	const list = findActiveList(s, id);
	return commitItems(s, list, fn(list), c);
}

export const mkItems = (
	texts: readonly string[],
	start: number,
	actor: T.HubListActorRef,
	c: T.ReduceContext
): T.HubListItem[] =>
	texts.map((text, idx) => ({
		id: c.nextId('item'),
		text,
		done: false,
		order: start + idx,
		createdAt: c.nowIso,
		createdBy: actor,
		doneAt: null,
		doneBy: null,
		isNewForOwner: actor.kind === 'agent'
	}));

export function addReceipt(
	s: T.HubListsSnapshot,
	list: T.HubList,
	items: T.HubListItem[],
	ctx: T.ReduceContext & { actor: T.HubListActorRef; kind: T.HubListChatReceipt['kind'] }
): T.HubListsSnapshot {
	const receipt: T.HubListChatReceipt = {
		id: ctx.nextId('receipt'),
		agentId: ctx.actor.id,
		agentName: ctx.actor.name,
		listId: list.id,
		listName: list.name,
		area: list.area,
		kind: ctx.kind,
		itemIds: items.map((i) => i.id),
		itemTexts: items.map((i) => i.text),
		createdAt: ctx.nowIso,
		undone: false
	};
	return { ...s, receipts: [...s.receipts, receipt] };
}

const you = (id: string): T.HubListActorRef => ({ kind: 'owner', id, name: 'You' });
const nextOrder = (items: readonly T.HubListItem[]) =>
	items.reduce((m, i) => (i.done ? m : Math.max(m, i.order)), -1) + 1;
const findItem = (l: T.HubList, id: string) =>
	l.items.find((i) => i.id === id) ?? fail('not-found', `Item not found: ${id}`);
const clean = (texts: readonly string[]) => {
	const out = texts.map((t) => t.trim()).filter(Boolean);
	return out.length > 0 ? out : fail('invalid-input', 'Item text required');
};

function agentList(
	s: T.HubListsSnapshot,
	a: { listId: string; agentId: string; agentName: string }
) {
	const list = findActiveList(s, a.listId);
	if (!list.allowedAgentIds.includes(a.agentId))
		fail('agent-forbidden', `Agent ${a.agentId} denied`);
	return { list, actor: { kind: 'agent', id: a.agentId, name: a.agentName } as T.HubListActorRef };
}

function moveTodo(l: T.HubList, itemId: string, toIndex: number): T.HubListItem[] {
	const todo = l.items.filter((i) => !i.done).sort((x, y) => x.order - y.order);
	const from = todo.findIndex((i) => i.id === itemId);
	if (from === -1) fail('not-found', `Active item not found: ${itemId}`);
	const [moved] = todo.splice(from, 1);
	todo.splice(Math.max(0, Math.min(toIndex, todo.length)), 0, moved);
	return [...todo.map((i, order) => ({ ...i, order })), ...l.items.filter((i) => i.done)];
}

export const itemActionReducers = {
	'add-items': (s, a, c) =>
		mapItems(s, a.listId, c, (l) => [
			...l.items,
			...mkItems(clean(a.texts), nextOrder(l.items), you(c.ownerId), c)
		]),
	'toggle-item': (s, a, c) =>
		mapItems(s, a.listId, c, (l) => {
			const done = a.done ?? !findItem(l, a.itemId).done;
			const p = {
				done,
				doneAt: done ? c.nowIso : null,
				doneBy: done ? you(c.ownerId) : null,
				isNewForOwner: false
			};
			return l.items.map((i) => (i.id === a.itemId ? { ...i, ...p } : i));
		}),
	'edit-item': (s, a, c) =>
		mapItems(s, a.listId, c, (l) => {
			findItem(l, a.itemId);
			const text = a.text.trim() || fail('invalid-input', 'Item text is required');
			return l.items.map((i) => (i.id === a.itemId ? { ...i, text } : i));
		}),
	'reorder-item': (s, a, c) => mapItems(s, a.listId, c, (l) => moveTodo(l, a.itemId, a.toIndex)),
	'delete-item': (s, a, c) =>
		mapItems(s, a.listId, c, (l) => {
			findItem(l, a.itemId);
			return l.items.filter((i) => i.id !== a.itemId);
		}),
	'restore-item': (s, a, c) =>
		mapItems(s, a.listId, c, (l) => [...l.items.filter((i) => i.id !== a.item.id), a.item]),
	'clear-done': (s, a, c) => mapItems(s, a.listId, c, (l) => l.items.filter((i) => !i.done)),
	'restore-done': (s, a, c) => {
		const ids = new Set(a.items.map((i) => i.id));
		return mapItems(s, a.listId, c, (l) => [...l.items.filter((i) => !ids.has(i.id)), ...a.items]);
	},
	'agent-add-items': (s, a, c) => {
		const { list, actor } = agentList(s, a);
		const added = mkItems(clean(a.texts), nextOrder(list.items), actor, c);
		const items = [...list.items, ...added];
		const changeText = `${items.filter((i) => i.isNewForOwner).length} new from ${a.agentName}`;
		return addReceipt(commitItems(s, list, items, { ...c, changeText }), list, added, {
			...c,
			actor,
			kind: 'added-items'
		});
	},
	'agent-tick-item': (s, a, c) => {
		const { list, actor } = agentList(s, a);
		const target = findItem(list, a.itemId);
		if (target.done) fail('invalid-input', 'Item is already done');
		const items = list.items.map((i) =>
			i.id === target.id ? { ...i, done: true, doneAt: c.nowIso, doneBy: actor } : i
		);
		const next = commitItems(s, list, items, { ...c, changeText: `${a.agentName} ticked 1 today` });
		return addReceipt(next, list, [target], { ...c, actor, kind: 'ticked-item' });
	}
} satisfies {
	[P in T.HubListItemAction['action']]: T.ActionReducer<Extract<T.HubListAction, { action: P }>>;
};
