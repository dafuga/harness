<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<!-- @harness-uid u_hlrowsvelt -->
<script lang="ts">
	import { tokenizeItemText } from '$reports/lib/projects-sessions/hub-home/hubLists';
	import type { HubListItemRowProps } from './hubListItemRow.types';
	import {
		attributionLabel,
		editedText,
		nextSwipeOpen,
		ROW_ICON_PATHS,
		rowKeyAction
	} from './hubListItemRow';

	let {
		item,
		index,
		totalActive,
		pendingDone = false,
		isDragging = false,
		isDropTarget = false,
		readOnly = false,
		onToggle,
		onUndoTick,
		onEdit,
		onDelete,
		onMoveKeyboard,
		onDragStart,
		onDragOver,
		onDrop,
		onDragEnd
	}: HubListItemRowProps = $props();

	let editing = $state(false);
	let draft = $state('');
	let swipeOpen = $state(false);
	let swipeStartX = 0;

	const checked = $derived(item.done || pendingDone);
	const attribution = $derived(attributionLabel(item));
	const segments = $derived(tokenizeItemText(item.text));

	function startEdit(): void {
		if (readOnly) return;
		draft = item.text;
		editing = true;
	}

	function commit(): void {
		if (!editing) return;
		editing = false;
		const text = editedText(draft, item.text);
		if (text) onEdit(item.id, text);
	}

	function onEditKey(event: KeyboardEvent): void {
		if (event.key !== 'Enter' && event.key !== 'Escape') return;
		event.preventDefault();
		if (event.key === 'Enter') commit();
		else editing = false;
	}

	/** Only keys on the row itself act; keys from the checkbox or the editor do not. */
	function onRowKey(event: KeyboardEvent): void {
		if (event.target !== event.currentTarget || editing || readOnly) return;
		const action = rowKeyAction(event.key, event.altKey);
		if (!action) return;
		event.preventDefault();
		if (action === 'edit') startEdit();
		else if (action === 'delete') onDelete(item.id);
		else onMoveKeyboard?.(item.id, action);
	}

	function startDrag(event: DragEvent): void {
		const row = (event.currentTarget as HTMLElement | null)?.closest('.hl-item');
		if (event.dataTransfer) {
			event.dataTransfer.effectAllowed = 'move';
			event.dataTransfer.setData('text/plain', item.id);
			if (row instanceof HTMLElement) event.dataTransfer.setDragImage(row, 16, 16);
		}
		onDragStart?.(item.id);
	}
</script>

<!-- A list row takes focus so keyboard users can reorder and delete it. -->
<!-- svelte-ignore a11y_no_noninteractive_tabindex -->
<!-- svelte-ignore a11y_no_noninteractive_element_interactions -->
<hx-li
	class="hl-item"
	data-done={item.done ? 'true' : 'false'}
	data-pending-done={pendingDone ? 'true' : undefined}
	data-dragging={isDragging ? 'true' : undefined}
	data-drop-target={isDropTarget ? 'true' : undefined}
	data-read-only={readOnly ? 'true' : undefined}
	data-swiped={swipeOpen ? 'true' : undefined}
	tabindex="0"
	onkeydown={onRowKey}
	onpointerdown={(event: PointerEvent) => (swipeStartX = event.clientX)}
	onpointerup={(event: PointerEvent) => {
		if (event.pointerType === 'touch') {
			swipeOpen = nextSwipeOpen(swipeOpen, event.clientX - swipeStartX);
		}
	}}
	ondragover={(event: DragEvent) => {
		event.preventDefault();
		onDragOver?.(item.id);
	}}
	ondrop={(event: DragEvent) => {
		event.preventDefault();
		onDrop?.(item.id);
	}}
>
	{#if isDropTarget}
		<hx-span class="hl-item-drop-target" aria-hidden="true"></hx-span>
	{/if}
	{#if item.done}
		<hx-span class="hl-grip-gap" aria-hidden="true"></hx-span>
	{:else}
		<hx-span
			class="hl-grip"
			aria-hidden="true"
			title={`Drag to reorder, item ${index + 1} of ${totalActive}`}
			data-disabled={readOnly ? 'true' : undefined}
			draggable={readOnly ? 'false' : 'true'}
			ondragstart={startDrag}
			ondragend={() => onDragEnd?.()}
		>
			<hx-svg class="hl-ico" viewBox="0 0 24 24" aria-hidden="true">
				<hx-svg-path d={ROW_ICON_PATHS.grip} />
			</hx-svg>
		</hx-span>
	{/if}
	<hx-button
		class="hl-box"
		type="button"
		role="checkbox"
		aria-checked={checked ? 'true' : 'false'}
		aria-label={item.text}
		data-on={checked ? 'true' : undefined}
		disabled={readOnly}
		onclick={() => onToggle(item.id)}
	>
		{#if checked}
			<hx-svg class="hl-ico" viewBox="0 0 24 24" aria-hidden="true">
				<hx-svg-path d={ROW_ICON_PATHS.tick} />
			</hx-svg>
		{/if}
	</hx-button>
	<hx-span class="hl-main">
		{#if editing}
			<hx-input
				class="hl-edit"
				type="text"
				aria-label="Item text"
				bind:value={draft}
				onkeydown={onEditKey}
				onblur={commit}
			/>
		{:else}
			<hx-span
				class="hl-text"
				role="button"
				tabindex={readOnly ? -1 : 0}
				aria-label={`Edit ${item.text}`}
				data-checked={checked ? 'true' : undefined}
				onclick={startEdit}
				onkeydown={(event: KeyboardEvent) => {
					if (event.key !== 'Enter') return;
					event.preventDefault();
					startEdit();
				}}
			>
				{#each segments as segment, segmentIndex (segmentIndex)}
					{#if segment.kind === 'link' && segment.href}
						<hx-a
							href={segment.href}
							target="_blank"
							rel="noopener noreferrer"
							onclick={(event: MouseEvent) => event.stopPropagation()}>{segment.text}</hx-a
						>
					{:else}{segment.text}{/if}
				{/each}
			</hx-span>
		{/if}
		{#if attribution}
			<hx-small class="hl-attr">{attribution}</hx-small>
		{/if}
	</hx-span>
	<hx-span class="hl-end">
		{#if item.isNewForOwner && !item.done}
			<hx-span class="hl-new">New</hx-span>
		{/if}
		{#if pendingDone}
			<hx-button class="hl-undo" type="button" onclick={() => onUndoTick?.(item.id)}>Undo</hx-button
			>
		{/if}
		{#if !readOnly}
			<hx-button
				class="hl-delete"
				type="button"
				aria-label={`Delete ${item.text}`}
				onclick={() => onDelete(item.id)}
			>
				<hx-svg class="hl-ico" viewBox="0 0 24 24" aria-hidden="true">
					<hx-svg-path d={ROW_ICON_PATHS.trash} />
				</hx-svg>
			</hx-button>
		{/if}
	</hx-span>
</hx-li>
