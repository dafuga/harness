<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import Pill from '../../explorer-ui/explorer-kit/Pill.svelte';
	import DetailList from '../../shared-primitives/DetailList.svelte';
	import type { PartContractData } from './PartContract.types';
	let {
		contract,
		factory = false,
		usedBy,
		openPart
	}: {
		contract?: PartContractData;
		factory?: boolean;
		usedBy?: string[];
		openPart?: (id: string) => void;
	} = $props();
	const rows = $derived([
		{ title: 'Takes in', values: contract?.inputs },
		{ title: factory ? 'Gives back' : 'Tells the page', values: contract?.outputs },
		{ title: 'Reads', values: contract?.reads },
		{ title: 'Saves', values: contract?.saves },
		...(contract?.states.length ? [{ title: 'States', values: contract.states }] : [])
	]);
</script>

<hx-section
	class="contract"
	data-part="PartContract"
	data-harness-component="part-contract"
	aria-label="Contract"
>
	<hx-h3>Contract</hx-h3>
	{#if contract}
		<DetailList {rows} grouped={false} className="part-values" rowKey={(row) => row.title}>
			{#snippet label(row)}{row.title}{/snippet}
			{#snippet children(row)}{#each row.values ?? [] as value}<hx-div>{value}</hx-div
					>{:else}<hx-span>Not published</hx-span>{/each}{/snippet}
		</DetailList>
		{#if contract.errors.length}
			<hx-h3>If something goes wrong</hx-h3>
			{#each contract.errors as error}<hx-div>{error}</hx-div>{/each}
		{/if}
	{:else}<hx-p role="status">Contract unavailable.</hx-p>{/if}
	{#if usedBy !== undefined}
		<hx-h3>Used by</hx-h3>
		{#if usedBy.length}
			<hx-div class="links">
				{#each usedBy as name}
					{#if openPart}<hx-button
							type="button"
							data-action="openPart"
							onclick={() => openPart?.(name)}>{name}</hx-button
						>{:else}<Pill variant="compact">{name}</Pill>{/if}
				{/each}
			</hx-div>
		{:else}
			<hx-p class="mut">No page uses this part directly.</hx-p>
		{/if}
	{/if}
</hx-section>

<style>
	.contract {
		display: grid;
		gap: var(--hx-space-4);
		font-size: var(--hx-type-size-sm);
		line-height: var(--hx-style-leading-tight);
		overflow-wrap: anywhere;
		margin-top: var(--hx-space-4);
		width: 399px;
	}
	h3,
	p,
	.contract :global(dl),
	.contract :global(dd) {
		margin: 0;
	}
	h3 {
		font-size: var(--hx-type-size-sm);
	}
	.contract :global(dl.part-values) {
		display: grid;
		grid-template-columns: minmax(0, 96px) minmax(0, 1fr);
		gap: var(--hx-space-4) var(--hx-space-8);
	}
	.contract :global(dt),
	.contract :global(dd span),
	.mut {
		color: var(--hx-color-text-muted);
	}
	.links {
		display: flex;
		flex-wrap: wrap;
		gap: var(--hx-space-8);
	}
	button {
		min-height: 44px;
		padding: 0 var(--hx-space-12);
		font: inherit;
		color: inherit;
		background: var(--hx-color-border);
		border: var(--hx-border-thin) solid transparent;
		border-radius: var(--hx-radius-pill);
		cursor: pointer;
	}
	button:hover {
		border-color: var(--hx-color-border-strong);
	}
</style>
