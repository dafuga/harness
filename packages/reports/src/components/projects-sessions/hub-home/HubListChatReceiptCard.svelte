<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<!-- @harness-uid u_u2mx4b7qzd -->
<script lang="ts">
	import '../../../lib/styles/hub-home/personal-lists-home.css';
	import HarnessIcon from '$reports/components/explorer-ui/HarnessIcon.svelte';
	import { lisbonParts } from '$reports/lib/projects-sessions/hub-home/hubCalendarModel';
	import type { HubListChatReceipt } from '$reports/lib/projects-sessions/hub-home/hubLists.types';

	/** A compact receipt for a Lists change made by an agent in chat. It holds no inputs. */
	let {
		receipt,
		onUndo,
		onOpenList
	}: {
		receipt: HubListChatReceipt;
		onUndo: (receiptId: string) => Promise<void> | void;
		onOpenList: (listId: string) => void;
	} = $props();

	const titleId = $props.id();
	const headline = $derived(headlineOf(receipt));
	const detail = $derived(detailOf(receipt));
	let pending = $state(false);

	function headlineOf(item: HubListChatReceipt): string {
		if (item.kind === 'created-list') return `New list: ${item.listName}`;
		if (item.kind === 'ticked-item') return `Ticked on ${item.listName}`;
		return `Added to ${item.listName}`;
	}

	function countOf(item: HubListChatReceipt): string {
		const count = item.itemTexts.length;
		return `${count} ${count === 1 ? 'item' : 'items'}`;
	}

	function areaWord(item: HubListChatReceipt): string {
		return item.area === 'work' ? 'Work' : 'Personal';
	}

	function detailOf(item: HubListChatReceipt): string {
		if (item.kind === 'created-list') {
			const area = item.area ? [areaWord(item)] : [];
			if (item.itemTexts.length === 0) {
				return [...area, 'no items yet', 'not on Home'].join(' · ');
			}
			return [...area, countOf(item)].join(' · ');
		}
		const time = lisbonParts(Date.parse(item.createdAt)).time;
		return `${countOf(item)} · ${time}`;
	}

	async function undo() {
		if (pending || receipt.undone) return;
		pending = true;
		try {
			await onUndo(receipt.id);
		} finally {
			pending = false;
		}
	}
</script>

<hx-article
	class="lrec"
	aria-labelledby={titleId}
	data-kind={receipt.kind}
	data-undone={receipt.undone ? 'true' : 'false'}
>
	<hx-div class="lrec-head">
		<hx-span class="lrec-icon">
			<HarnessIcon name={receipt.kind === 'ticked-item' ? 'check' : 'list'} size={16} />
		</hx-span>
		<hx-div class="lrec-title-wrap">
			<hx-h3 id={titleId} class="lrec-title">{headline}</hx-h3>
			<hx-p class="lrec-detail">{detail}</hx-p>
		</hx-div>
		{#if receipt.undone}<hx-span class="lrec-state">Undone</hx-span>{/if}
	</hx-div>
	{#if receipt.itemTexts.length > 0}
		<hx-ul class="lrec-items">
			{#each receipt.itemTexts as text, index (index)}
				<hx-li>{text}</hx-li>
			{/each}
		</hx-ul>
	{/if}
	<hx-footer class="lrec-actions">
		{#if !receipt.undone}
			<hx-button type="button" class="lrec-undo" disabled={pending} onclick={undo}>Undo</hx-button>
		{/if}
		{#if !(receipt.undone && receipt.kind === 'created-list')}
			<hx-button
				type="button"
				class="lrec-open"
				onclick={() => onOpenList(receipt.listId)}>Open list</hx-button
			>
		{/if}
	</hx-footer>
</hx-article>
