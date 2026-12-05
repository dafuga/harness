// @harness-uid u_hl52actsbc
import type { HubListAction, HubListsActions, HubListsSnapshot } from './hubLists.types';

/** Builds typed client callbacks over a single wire mutation dispatcher. */
export function createHubListsActions(
	mutate: (action: HubListAction) => Promise<HubListsSnapshot | null>
): HubListsActions {
	return {
		createList: (input) => mutate({ action: 'create-list', ...input }),
		updateList: (listId, patch) => mutate({ action: 'update-list', listId, ...patch }),
		deleteList: (listId) => mutate({ action: 'delete-list', listId }),
		restoreList: (list) => mutate({ action: 'restore-list', list }),
		setHome: (listId, showOnHome) => mutate({ action: 'set-home', listId, showOnHome }),
		setDue: (listId, due) => mutate({ action: 'set-due', listId, due }),
		setAgents: (listId, allowedAgentIds) =>
			mutate({ action: 'set-agents', listId, allowedAgentIds }),
		markSeen: (listId) => mutate({ action: 'mark-seen', listId }),
		addItems: (listId, texts) => mutate({ action: 'add-items', listId, texts }),
		toggleItem: (listId, itemId, done) =>
			mutate(
				done === undefined
					? { action: 'toggle-item', listId, itemId }
					: { action: 'toggle-item', listId, itemId, done }
			),
		editItem: (listId, itemId, text) => mutate({ action: 'edit-item', listId, itemId, text }),
		reorderItem: (listId, itemId, toIndex) =>
			mutate({ action: 'reorder-item', listId, itemId, toIndex }),
		deleteItem: (listId, itemId) => mutate({ action: 'delete-item', listId, itemId }),
		restoreItem: (listId, item) => mutate({ action: 'restore-item', listId, item }),
		clearDone: (listId) => mutate({ action: 'clear-done', listId }),
		restoreDone: (listId, items) => mutate({ action: 'restore-done', listId, items }),
		agentAddItems: (input) => mutate({ action: 'agent-add-items', ...input }),
		agentTickItem: (input) => mutate({ action: 'agent-tick-item', ...input }),
		agentCreateList: (input) => mutate({ action: 'agent-create-list', ...input }),
		undoAgentReceipt: (receiptId) => mutate({ action: 'undo-agent-receipt', receiptId })
	};
}
