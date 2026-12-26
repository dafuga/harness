<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import {
		CODE_FILTER_TYPES,
		filterCodeItems,
		type CodeFilterType,
		type ProjectCodeItem
	} from '$reports/lib/projects-sessions/hub-home/projectCodeData';
	import ListRow from './ListRow.svelte';

	let {
		items = [],
		query = ''
	}: {
		items?: readonly ProjectCodeItem[];
		query?: string;
	} = $props();

	let selected = $state<CodeFilterType>('All');
	const visible = $derived(filterCodeItems(items, selected, query));
</script>

<hx-section
	class="pct-wrap"
	data-part="ProjectCodeTab"
	data-harness-component="project-code-tab"
	aria-label="Code"
>
	<hx-div class="strip pct-chips" role="group" aria-label="Type">
		{#each CODE_FILTER_TYPES as type (type)}
			<hx-button type="button" aria-pressed={selected === type} onclick={() => (selected = type)}
				>{type}</hx-button
			>
		{/each}
	</hx-div>
	<hx-div class="oh-group">
		<hx-div class="pct-head">
			<hx-h2>{selected === 'All' ? 'Code' : selected}</hx-h2>
			<hx-span class="pct-count">{visible.length}</hx-span>
		</hx-div>
		{#if visible.length}
			<hx-div class="pct-rows">
				{#each visible as item (item.id)}
					<ListRow title={item.title} quietLine={item.summary}>
						{#snippet actions()}
							<hx-span class="pct-pill">{item.kind}</hx-span>
						{/snippet}
					</ListRow>
				{/each}
			</hx-div>
		{:else}
			<hx-p class="pct-empty"
				>{items.length ? 'No match.' : 'No code items recorded for this project.'}</hx-p
			>
		{/if}
	</hx-div>
</hx-section>

<style>
	.pct-wrap {
		display: grid;
		gap: var(--hx-space-12);
	}
	.pct-head {
		display: flex;
		align-items: baseline;
		gap: var(--hx-space-8);
		margin-bottom: var(--hx-space-8);
	}
	.pct-head h2 {
		margin: 0;
		font-size: var(--hx-type-size-md);
		font-weight: var(--hx-style-weight-semibold);
	}
	.pct-count,
	.pct-empty {
		color: var(--hx-color-text-muted);
		font-size: var(--hx-type-size-compact);
		margin: 0;
	}
	.pct-rows {
		border-top: var(--hx-border-thin) solid var(--oh-line, var(--hx-color-border));
	}
	.pct-pill {
		flex: none;
		padding: var(--hx-space-2) var(--hx-space-8);
		border-radius: var(--hx-radius-pill);
		background: var(--oh-line, var(--hx-color-surface-raised));
		color: var(--hx-color-text-muted);
		font-size: var(--hx-type-size-xs);
		font-weight: var(--hx-style-weight-medium);
	}
</style>
