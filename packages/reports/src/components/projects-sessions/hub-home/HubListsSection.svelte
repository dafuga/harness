<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<!-- @harness-uid u_w9f30xlsec -->
<script lang="ts">
	// The item rows have their own sheet; the page that mounts them loads it.
	import '$reports/lib/styles/hub-home/personal-lists-items.css';
	import type {
		HubList,
		HubListAgentOption,
		HubListCreateInput,
		HubListDue,
		HubListsSnapshot
	} from '$reports/lib/projects-sessions/hub-home/hubLists.types';
	import type { HubScope } from '$reports/lib/projects-sessions/hub-home/hubScope.types';
	import HubListDetailPage from './HubListDetailPage.svelte';
	import HubListDueDialog from './HubListDueDialog.svelte';
	import HubListsPage from './HubListsPage.svelte';
	import HubNewListDialog from './HubNewListDialog.svelte';
	import type { PersonalWorkspaceLists } from './hubPersonalWorkspace.types';

	const UNDO_BANNER_MS = 6000;

	/** The Lists page: the index, one open list, its dialogs and the Undo for a deleted list. */
	let {
		lists,
		scope,
		nowMs,
		agents,
		openListId,
		onOpenList,
		onSwitchScope
	}: {
		lists: PersonalWorkspaceLists;
		scope: HubScope;
		nowMs: number;
		agents: readonly HubListAgentOption[];
		openListId: string | null;
		onOpenList: (listId: string | null) => void;
		onSwitchScope: (scope: HubScope) => void;
	} = $props();

	let dialog = $state<'new' | 'edit' | 'due' | 'tracking' | null>(null);
	let createdId = $state<string | null>(null);
	let deleted = $state<HubList | null>(null);
	const all = $derived(lists.snapshot?.lists ?? []);
	const current = $derived(all.find((list) => list.id === openListId && !list.deletedAt) ?? null);

	$effect(() => {
		if (!deleted) return;
		const timer = setTimeout(() => (deleted = null), UNDO_BANNER_MS);
		return () => clearTimeout(timer);
	});

	function saved(result: HubListsSnapshot | null): HubListsSnapshot {
		if (!result) throw new Error(lists.error ?? 'That change was not saved.');
		return result;
	}

	async function create(input: HubListCreateInput): Promise<void> {
		const before = new Set(all.map((list) => list.id));
		const next = saved(await lists.actions.createList(input));
		const made = next.lists.find((list) => !before.has(list.id));
		dialog = null;
		createdId = made?.id ?? null;
		if (made) onOpenList(made.id);
	}

	async function edit(list: HubList, input: HubListCreateInput): Promise<void> {
		const { actions } = lists;
		const { name, area } = input;
		if (name !== list.name || area !== list.area)
			saved(await actions.updateList(list.id, { name, area }));
		if (input.showOnHome !== list.showOnHome)
			saved(await actions.setHome(list.id, input.showOnHome));
		if (JSON.stringify(input.due) !== JSON.stringify(list.due))
			saved(await actions.setDue(list.id, input.due));
		if (input.allowedAgentIds.join() !== list.allowedAgentIds.join())
			saved(await actions.setAgents(list.id, input.allowedAgentIds));
		dialog = null;
	}

	async function saveDue(
		list: HubList,
		payload: { due: HubListDue | null; showOnHome?: boolean }
	): Promise<void> {
		saved(await lists.actions.setDue(list.id, payload.due));
		if (payload.showOnHome !== undefined && payload.showOnHome !== list.showOnHome)
			saved(await lists.actions.setHome(list.id, payload.showOnHome));
		dialog = null;
	}

	async function remove(listId: string): Promise<void> {
		const list = all.find((candidate) => candidate.id === listId);
		if (!list) return;
		const copy = $state.snapshot(list);
		if (!(await lists.actions.deleteList(listId))) return;
		deleted = copy;
		onOpenList(null);
	}

	function restore(list: HubList): void {
		deleted = null;
		void lists.actions.restoreList(list);
	}
</script>

{#if !lists.snapshot}
	<hx-p class="hp-section-meta" role="status">{lists.error ?? 'Loading lists.'}</hx-p>
{:else}
	{#if lists.error}<hx-p class="hp-section-meta" role="alert">{lists.error}</hx-p>{/if}
	{#if current}
		{#key current.id}
			<HubListDetailPage
				list={current}
				{agents}
				{nowMs}
				offline={lists.offline}
				autoFocusAdd={createdId === current.id}
				onBack={() => onOpenList(null)}
				onEditList={() => (dialog = 'edit')}
				onDeleteList={remove}
				onAddItems={async (id, texts) => void (await lists.actions.addItems(id, texts))}
				onToggleItem={async (id, item) => void (await lists.actions.toggleItem(id, item))}
				onEditItem={async (id, item, text) => void (await lists.actions.editItem(id, item, text))}
				onReorderItem={async (id, item, to) => void (await lists.actions.reorderItem(id, item, to))}
				onDeleteItem={async (id, item) => void (await lists.actions.deleteItem(id, item))}
				onRestoreItem={async (id, item) => void (await lists.actions.restoreItem(id, item))}
				onClearDone={async (id) => void (await lists.actions.clearDone(id))}
				onRestoreDone={async (id, items) => void (await lists.actions.restoreDone(id, items))}
				onToggleHome={async (id, on) => void (await lists.actions.setHome(id, on))}
				onOpenDueDialog={(mode) => (dialog = mode ?? 'due')}
				onUpdateAgents={async (id, ids) => void (await lists.actions.setAgents(id, ids))}
			/>
		{/key}
	{:else}
		<HubListsPage
			lists={all}
			{scope}
			{nowMs}
			offline={lists.offline}
			deletedListBanner={deleted
				? { listName: deleted.name, onUndo: () => deleted && restore(deleted) }
				: null}
			onOpenList={(id) => onOpenList(id)}
			onNewList={() => (dialog = 'new')}
			{onSwitchScope}
		/>
	{/if}
{/if}

{#if dialog === 'new' || dialog === 'edit'}
	<HubNewListDialog
		open
		mode={dialog === 'edit' ? 'edit' : 'create'}
		initialList={dialog === 'edit' ? current : null}
		currentScope={scope}
		{agents}
		onSubmit={(input) => (dialog === 'edit' && current ? edit(current, input) : create(input))}
		onClose={() => (dialog = null)}
	/>
{:else if dialog && current}
	<HubListDueDialog
		open
		listName={current.name}
		initialDue={current.due}
		showOnHome={current.showOnHome}
		showHomeToggle={dialog === 'tracking'}
		onSave={(payload) => (current ? saveDue(current, payload) : undefined)}
		onClose={() => (dialog = null)}
	/>
{/if}

<style>
	/* Only a due list can be completed here, so other reminder rows offer no Done. */
	:global(.hh-home .hc-done:not([aria-label$=' left done'])) {
		display: none;
	}

	/* On a phone an open list owns the screen's foot: the Agents dock would cover Add. */
	@media (max-width: 560px) {
		:global(body:has(.hd-add) .hd-bar) {
			display: none;
		}
	}
</style>
