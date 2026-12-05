<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<!-- @harness-uid u_sj3cvtm5gm -->
<script lang="ts">
	import { tick } from 'svelte';
	import type { Attachment } from 'svelte/attachments';
	import { SvelteSet } from 'svelte/reactivity';
	import HubHomeBoardCards from './HubHomeBoardCards.svelte';
	import { emptyColumn } from './hubHomeBoardText';
	import type { BoardColumnId, BoardViewColumn } from './hubHomeBoardView.types';

	let {
		columns,
		column,
		search,
		show,
		swipe,
		now,
		partial,
		web
	}: {
		columns: BoardViewColumn[];
		column: BoardColumnId;
		search: string;
		show: (key: string, trigger: HTMLElement) => void;
		swipe: Attachment<HTMLElement>;
		now: number;
		partial: boolean;
		web: boolean;
	} = $props();

	const expanded = new SvelteSet<BoardColumnId>();
	const previewLimit = 4;
	async function expand(id: BoardColumnId, trigger: HTMLButtonElement) {
		const list = trigger.previousElementSibling;
		expanded.add(id);
		await tick();
		if (list instanceof HTMLElement) list.focus({ preventScroll: true });
	}
</script>

<hx-div class="hb-columns" {@attach swipe}>
	{#each columns as entry (entry.id)}
		{@const preview = web && !expanded.has(entry.id)}
		{@const remaining = entry.cards.length - previewLimit}
		<hx-section
			class="hb-column"
			id={`hb-column-${entry.id}`}
			data-column={entry.id}
			data-selected={column === entry.id}
			aria-label={entry.label}
		>
			<hx-div class="hb-column-head">
				<hx-span class="hb-mark" aria-hidden="true"></hx-span>
				<hx-h2
					id={entry.id === 'needs' || (web && entry.id === 'waiting')
						? 'hh-needs-title'
						: undefined}
				>
					{entry.label}
				</hx-h2>
				<hx-span class="hb-count">
					{entry.total}{entry.id === 'done' ? (partial ? ' in the last day' : ' this week') : ''}
				</hx-span>
			</hx-div>
			{#if entry.cards.length}
				<HubHomeBoardCards
					cards={preview ? entry.cards.slice(0, previewLimit) : entry.cards}
					label={`${entry.label} tasks`}
					{now}
					{show}
				/>
			{:else}
				<hx-p class="hb-empty">{emptyColumn(entry.id, search)}</hx-p>
			{/if}
			{#if preview && remaining > 0}
				<hx-button
					class="po-action hb-show-more"
					type="button"
					onclick={(event) => expand(entry.id, event.currentTarget)}
				>
					Show {remaining} more
				</hx-button>
			{/if}
			{#if entry.total > entry.cards.length}
				<hx-p class="hb-empty">{entry.total - entry.cards.length} older tasks are not listed</hx-p>
			{/if}
		</hx-section>
	{/each}
</hx-div>
