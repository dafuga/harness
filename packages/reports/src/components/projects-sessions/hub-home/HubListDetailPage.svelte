<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<!-- @harness-uid u_hldetailpage1 -->
<script lang="ts">
	import '../../../lib/styles/hub-home/personal-lists-detail.css';
	import { computeListProgress } from '$reports/lib/projects-sessions/hub-home/hubLists';
	import HubListDetailSidebar from './HubListDetailSidebar.svelte';
	import HubListItemRow from './HubListItemRow.svelte';
	import * as H from './hubListDetailHelpers';
	/** One open list: add, tick (with a short Undo window), edit, reorder, delete and track it. */
	const props: H.HubListDetailPageProps = $props();
	let showAllDone = $state(false);
	const list = $derived(props.list);
	const offline = $derived(props.offline ?? false);
	const progress = $derived(computeListProgress(list));
	const active = $derived(H.activeItems(list.items));
	const done = $derived(H.doneItems(list.items));
	const shownDone = $derived(H.visibleDoneItems(done, showAllDone));
	const hidden = $derived(H.hiddenDoneCount(done, showAllDone));
	let addText = $state('');
	let addField: HTMLTextAreaElement | undefined = $state();
	let confirmingDelete = $state(false);
	let pendingIds = $state<string[]>([]);
	let dragId = $state<string | null>(null);
	let dropId = $state<string | null>(null);
	let toast = $state<H.HubListToast | null>(null);
	const ticks = H.createTickQueue(
		(itemId) => void props.onToggleItem(list.id, itemId),
		(ids) => (pendingIds = ids)
	);
	const toasts = H.createToastTimer((next) => (toast = next), H.UNDO_TOAST_MS);
	$effect(() => {
		if (props.autoFocusAdd) addField?.focus();
	});
	/** On teardown, ticks still waiting for their delay are committed so no tick is lost. */
	$effect(() => () => ticks.flush());
	/** A tick strikes the row through at once; it moves into Done after the delay unless undone. */
	function onToggle(itemId: string): void {
		const item = list.items.find((candidate) => candidate.id === itemId);
		if (!item) return;
		if (item.done) void props.onToggleItem(list.id, itemId);
		else if (ticks.has(itemId)) ticks.cancel(itemId);
		else ticks.schedule(itemId, props.tickDelayMs ?? H.TICK_DELAY_MS);
	}
	function deleteItem(itemId: string): void {
		const item = list.items.find((candidate) => candidate.id === itemId);
		if (!item) return;
		void props.onDeleteItem(list.id, itemId);
		toasts.show({
			message: `Deleted "${item.text}"`,
			undo: () => void props.onRestoreItem(list.id, item)
		});
	}
	function clearDone(): void {
		const cleared = done;
		void props.onClearDone(list.id);
		toasts.show({
			message: `Cleared ${cleared.length} done`,
			undo: () => void props.onRestoreDone(list.id, cleared)
		});
	}
	function moveByKey(itemId: string, direction: 'up' | 'down'): void {
		const target = H.moveTarget(active, itemId, direction);
		if (target !== null) void props.onReorderItem(list.id, itemId, target);
	}
	function setAddText(event: Event): void {
		addText = (event.currentTarget as HTMLTextAreaElement).value;
	}
	function dropOn(overId: string): void {
		const target = H.dropTarget(active, dragId, overId);
		if (dragId && target !== null) void props.onReorderItem(list.id, dragId, target);
		dragId = null;
		dropId = null;
	}
	function addItems(): void {
		const texts = H.itemsFromAddText(addText);
		addText = '';
		if (texts.length > 0) void props.onAddItems(list.id, texts);
	}
	function onAddKey(event: KeyboardEvent): void {
		if (event.key !== 'Enter' || event.shiftKey) return;
		event.preventDefault();
		addItems();
	}
	function requestDelete(): void {
		if (H.deleteNeedsConfirm(list.items)) confirmingDelete = true;
		else void props.onDeleteList(list.id);
	}
	function endDrag(): void {
		dragId = null;
		dropId = null;
	}
	/** Props every row shares. Drag and keyboard moves work on rows that are not done. */
	const rowActions = $derived({
		readOnly: offline,
		onToggle,
		onUndoTick: ticks.cancel,
		onDelete: deleteItem,
		onEdit: (itemId: string, text: string) => void props.onEditItem(list.id, itemId, text),
		onMoveKeyboard: moveByKey,
		onDragStart: (itemId: string) => (dragId = itemId),
		onDragOver: (itemId: string) => (dropId = itemId),
		onDrop: dropOn,
		onDragEnd: endDrag
	});
</script>

<hx-div class="hd-page">
	<hx-div class="hd-main">
		<hx-div class="hd-list-heading">
			<hx-button class="hd-back" aria-label="Back to Lists" onclick={props.onBack}>‹</hx-button>
			<hx-button class="hd-crumb" onclick={props.onBack}>Lists /</hx-button>
			<hx-h1 class="hd-list-title">{list.name}</hx-h1>
			<hx-p class="hd-list-subtitle">
				{H.areaLabel(list.area)} list · {list.items.length} items · {progress.remaining} left
			</hx-p>
			<hx-div class="hd-actions">
				<hx-button class="hd-tracking" onclick={() => props.onOpenDueDialog('tracking')}
					>Tracking</hx-button
				>
				<hx-button class="hd-link" disabled={offline} onclick={props.onEditList}
					>Edit list</hx-button
				>
				<hx-button class="hd-link hd-danger" disabled={offline} onclick={requestDelete}
					>Delete list</hx-button
				>
			</hx-div>
		</hx-div>
		{#if confirmingDelete}
			<hx-div class="hd-confirm" role="alert">
				<hx-span>Delete this list? {progress.remaining} items are still left.</hx-span>
				<hx-button class="hd-btn-danger" onclick={() => props.onDeleteList(list.id)}
					>Delete anyway</hx-button
				>
				<hx-button class="hd-link" onclick={() => (confirmingDelete = false)}>Keep list</hx-button>
			</hx-div>
		{/if}
		{#if offline}
			<hx-p class="hd-offline" role="status"
				>You are offline. This list is read-only until you reconnect.</hx-p
			>
		{/if}
		<hx-div class="hd-add">
			<hx-textarea
				class="hd-add-field"
				rows="1"
				placeholder="Add an item"
				aria-label="Add an item"
				disabled={offline}
				bind:this={addField}
				value={addText}
				oninput={setAddText}
				onkeydown={onAddKey}
			></hx-textarea>
			<hx-button class="hd-btn" disabled={offline} onclick={addItems}>Add</hx-button>
		</hx-div>
		<hx-section class="hd-section" aria-labelledby="hd-todo-title">
			<hx-h2 class="hd-section-title" id="hd-todo-title"
				>To do <hx-span class="hd-count">{active.length}</hx-span></hx-h2
			>
			<hx-ul class="hd-list-rows">
				{#each active as item, index (item.id)}
					<HubListItemRow
						{...rowActions}
						{item}
						{index}
						totalActive={active.length}
						pendingDone={pendingIds.includes(item.id)}
						isDragging={dragId === item.id}
						isDropTarget={dropId === item.id && dragId !== item.id}
					/>
				{/each}
			</hx-ul>
		</hx-section>
		{#if done.length > 0}
			<hx-section class="hd-section" aria-labelledby="hd-done-title">
				<hx-div class="hd-section-head">
					<hx-h2 class="hd-section-title" id="hd-done-title"
						>Done <hx-span class="hd-count">{done.length}</hx-span></hx-h2
					>
					<hx-button class="hd-link" disabled={offline} onclick={clearDone}>Clear done</hx-button>
				</hx-div>
				<hx-ul class="hd-list-rows">
					{#each shownDone as item, index (item.id)}
						<HubListItemRow {...rowActions} {item} {index} totalActive={active.length} />
					{/each}
				</hx-ul>
				{#if done.length > H.DONE_PREVIEW_COUNT}
					<hx-button class="hd-link" onclick={() => (showAllDone = !showAllDone)}>
						{showAllDone ? 'Show fewer' : `Show ${hidden} more`}
					</hx-button>
				{/if}
			</hx-section>
		{/if}
		{#if toast}
			<hx-div class="hd-toast" role="status">
				<hx-span>{toast.message}</hx-span>
				<hx-button class="hd-toast-undo" onclick={toasts.undo}>Undo</hx-button>
			</hx-div>
		{/if}
	</hx-div>
	<HubListDetailSidebar
		{list}
		agents={props.agents}
		nowMs={props.nowMs}
		{offline}
		onToggleHome={(showOnHome) => props.onToggleHome(list.id, showOnHome)}
		onOpenDueDialog={() => props.onOpenDueDialog('due')}
		onUpdateAgents={(agentIds) => props.onUpdateAgents(list.id, agentIds)}
	/>
</hx-div>
