<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import DetailList from '../../shared-primitives/DetailList.svelte';
	import type { ProjectPart } from '$reports/lib/projects-sessions/hub-home/ProjectsFactory';
	type Contract = NonNullable<ProjectPart['contract']> & { reads?: string[]; saves?: string[] };
	let {
		contract,
		factory = false,
		usedBy,
		openPart
	}: {
		contract?: Contract;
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
	{#if usedBy?.length}
		<hx-h3>Used by</hx-h3>
		<hx-div class="links">
			{#each usedBy as name}
				{#if openPart}<hx-button
						type="button"
						data-action="openPart"
						onclick={() => openPart?.(name)}>{name}</hx-button
					>{:else}<hx-span>{name}</hx-span>{/if}
			{/each}
		</hx-div>
	{/if}
</hx-section>

<style>
	.contract {
		display: grid;
		gap: 10px;
		font-size: 14px;
		line-height: 1.5;
		overflow-wrap: anywhere;
		margin-top: 12px;
	}
	h3,
	.contract :global(dl),
	.contract :global(dd) {
		margin: 0;
	}
	h3 {
		font-size: 14.5px;
	}
	.contract :global(dl.part-values) {
		display: grid;
		grid-template-columns: minmax(0, 96px) minmax(0, 1fr);
		gap: 8px 12px;
	}
	.contract :global(dt),
	.contract :global(dd) span {
		color: var(--oh-muted, var(--hx-color-text-muted));
	}
	.links {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
	}
	button {
		min-height: 44px;
		padding: 0 12px;
		font: inherit;
		color: inherit;
		background: var(--oh-line);
		border: none;
		border-radius: 99px;
		cursor: pointer;
	}
</style>
