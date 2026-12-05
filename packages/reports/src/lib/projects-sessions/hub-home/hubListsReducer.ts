// @harness-uid u_hl52redubc
import type {
	ActionReducer,
	HubList,
	HubListAction,
	HubListActorRef,
	HubListApplyOptions,
	HubListArea,
	HubListChatReceipt,
	HubListDue,
	HubListItem,
	HubListMetaAction,
	HubListsSnapshot,
	ReduceContext
} from './hubLists.types';
import {
	addReceipt,
	commitItems,
	fail,
	findActiveList,
	formatChangedToday,
	itemActionReducers,
	mkItems,
	replaceList
} from './hubListsItemReducer';

function nextHomeOrder(lists: readonly HubList[]): number {
	return lists.reduce((max, list) => Math.max(max, list.homeOrder), 0) + 1;
}

function buildListRecord(
	spec: {
		name: string;
		area: HubListArea;
		showOnHome: boolean;
		homeOrder: number;
		due: HubListDue | null;
		allowedAgentIds: string[];
		items: HubListItem[];
		lastChangeText: string;
	},
	ctx: ReduceContext
): HubList {
	const name = spec.name.trim() || fail('invalid-input', 'List name is required');
	return {
		id: ctx.nextId('list'),
		name,
		area: spec.area,
		ownerId: ctx.ownerId,
		members: [{ actorId: ctx.ownerId, role: 'owner', addedAt: ctx.nowIso }],
		sharing: { mode: 'private', keyId: null, keyEpoch: 0, cipherSuite: null, envelopeVersion: 1 },
		showOnHome: spec.showOnHome,
		homeOrder: spec.homeOrder,
		due: spec.due,
		allowedAgentIds: [...new Set(spec.allowedAgentIds)],
		items: spec.items,
		createdAt: ctx.nowIso,
		updatedAt: ctx.nowIso,
		lastChangeText: spec.lastChangeText,
		allDoneAt: null
	};
}

function applyReceiptUndo(
	s: HubListsSnapshot,
	r: HubListChatReceipt,
	c: ReduceContext
): HubListsSnapshot {
	const list = s.lists.find((entry) => entry.id === r.listId && !entry.deletedAt);
	if (!list) return s;
	const ids = new Set(r.itemIds);
	if (r.kind === 'added-items') {
		return commitItems(
			s,
			list,
			list.items.filter((i) => !ids.has(i.id)),
			c
		);
	}
	if (r.kind === 'ticked-item') {
		const next = list.items.map((i) =>
			ids.has(i.id) ? { ...i, done: false, doneAt: null, doneBy: null } : i
		);
		return commitItems(s, list, next, c);
	}
	const untouched =
		list.items.length <= r.itemIds.length && list.items.every((i) => ids.has(i.id) && !i.done);
	return untouched ? { ...s, lists: s.lists.filter((entry) => entry.id !== list.id) } : s;
}

const listActionReducers = {
	'create-list': (s, a, c) => {
		const homeOrder = a.showOnHome ? nextHomeOrder(s.lists) : 0;
		const created = buildListRecord(
			{ ...a, homeOrder, items: [], lastChangeText: 'Add the first item' },
			c
		);
		return { ...s, lists: [...s.lists, created] };
	},
	'update-list': (s, a, c) => {
		const list = findActiveList(s, a.listId);
		const name =
			(a.name !== undefined ? a.name.trim() : list.name) ||
			fail('invalid-input', 'List name is required');
		return replaceList(s, {
			...list,
			name,
			area: a.area ?? list.area,
			updatedAt: c.nowIso,
			lastChangeText: formatChangedToday(c.nowIso, list.items)
		});
	},
	'delete-list': (s, a, c) => {
		const list = findActiveList(s, a.listId);
		return replaceList(s, { ...list, deletedAt: c.nowIso, updatedAt: c.nowIso });
	},
	'restore-list': (s, a, c) => {
		const restored: HubList = { ...a.list, deletedAt: null, updatedAt: c.nowIso };
		const exists = s.lists.some((list) => list.id === restored.id);
		return exists ? replaceList(s, restored) : { ...s, lists: [...s.lists, restored] };
	},
	'set-home': (s, a, c) => {
		const list = findActiveList(s, a.listId);
		const homeOrder = a.showOnHome && list.homeOrder <= 0 ? nextHomeOrder(s.lists) : list.homeOrder;
		return replaceList(s, { ...list, showOnHome: a.showOnHome, homeOrder, updatedAt: c.nowIso });
	},
	'set-due': (s, a, c) => {
		const list = findActiveList(s, a.listId);
		return replaceList(s, { ...list, due: a.due, updatedAt: c.nowIso });
	},
	'set-agents': (s, a, c) => {
		const list = findActiveList(s, a.listId);
		return replaceList(s, {
			...list,
			allowedAgentIds: [...new Set(a.allowedAgentIds)],
			updatedAt: c.nowIso
		});
	},
	'mark-seen': (s, a, c) => {
		const list = findActiveList(s, a.listId);
		const hadNew = list.items.some((item) => item.isNewForOwner);
		const items = list.items.map((item) =>
			item.isNewForOwner ? { ...item, isNewForOwner: false } : item
		);
		return replaceList(s, {
			...list,
			items,
			lastChangeText: hadNew ? formatChangedToday(c.nowIso, items) : list.lastChangeText
		});
	},
	'agent-create-list': (s, a, c) => {
		const texts = (a.texts ?? []).map((t) => t.trim()).filter(Boolean);
		const actor: HubListActorRef = { kind: 'agent', id: a.agentId, name: a.agentName };
		const items = mkItems(texts, 0, actor, c);
		const lastChangeText =
			items.length === 0 ? 'Add the first item' : `${items.length} new from ${a.agentName}`;
		const created = buildListRecord(
			{
				name: a.name,
				area: a.area,
				showOnHome: false,
				homeOrder: 0,
				due: null,
				allowedAgentIds: [a.agentId],
				items,
				lastChangeText
			},
			c
		);
		return addReceipt({ ...s, lists: [...s.lists, created] }, created, items, {
			...c,
			actor,
			kind: 'created-list'
		});
	},
	'undo-agent-receipt': (s, a, c) => {
		const receipt =
			s.receipts.find((r) => r.id === a.receiptId) ??
			fail('not-found', `Receipt not found: ${a.receiptId}`);
		if (receipt.undone) return s;
		const next = applyReceiptUndo(s, receipt, c);
		return {
			...next,
			receipts: next.receipts.map((r) => (r.id === receipt.id ? { ...r, undone: true } : r))
		};
	}
} satisfies {
	[K in HubListMetaAction['action']]: ActionReducer<Extract<HubListAction, { action: K }>>;
};

const ACTION_REDUCERS: Record<HubListAction['action'], ActionReducer<never>> = {
	...listActionReducers,
	...itemActionReducers
};

/** Pure immutable reducer for all 20 HubListAction variants. */
export function applyHubListAction(
	snapshot: HubListsSnapshot,
	action: HubListAction,
	options: HubListApplyOptions
): HubListsSnapshot {
	let seq = 0;
	const ctx: ReduceContext = {
		nowIso: options.nowIso,
		ownerId: options.ownerId ?? snapshot.lists[0]?.ownerId ?? 'owner',
		nextId: (prefix) =>
			options.idFactory
				? options.idFactory()
				: `${prefix}-${Date.parse(options.nowIso).toString(36)}-${++seq}`
	};
	const handler = ACTION_REDUCERS[action.action] as ActionReducer<typeof action>;
	const next = handler(snapshot, action, ctx);
	return { ...next, revision: snapshot.revision + 1, nowIso: options.nowIso };
}
