<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import PartContract from './PartContract.svelte';
	import StatusLabel from './StatusLabel.svelte';
	import type { ProjectPart } from '$reports/lib/projects-sessions/hub-home/ProjectsFactory';
	import { publishedGroups } from '$reports/lib/projects-sessions/hub-home/pageContracts';
	let {
		part,
		review,
		browse
	}: {
		part: ProjectPart;
		review?: () => void;
		browse?: (page: string, tab: ProjectPart['category'], query?: string) => void;
	} = $props();
	const groups = $derived(browse && part.category === 'Pages' ? publishedGroups(part.id) : []);
	let failed = $state(false);
</script>

<hx-details class="oh-group" data-part="PartCard" data-harness-component="part-card">
	<hx-summary>
		{#if part.image && !failed}<hx-img
				src={part.image}
				loading="lazy"
				alt={'Picture of ' + part.title}
				onerror={() => (failed = true)}
			/>{/if}
		<hx-span class="tags"
			><hx-span>{part.category === 'Factories' ? 'Factory' : part.category.slice(0, -1)}</hx-span
			><StatusLabel state={part.status} />
			{#if part.work?.queued}<hx-span class="queued">{part.work.queued} queued</hx-span
				>{/if}</hx-span
		>
		<hx-strong>{part.title}</hx-strong><hx-span class="sub">{part.id}</hx-span>
		{#if part.work?.running}<hx-span class="sub">{part.work.running} running now</hx-span>{/if}
	</hx-summary>
	{#if part.summary}<hx-p>{part.summary}</hx-p>{/if}
	{#if part.contract || part.usedBy?.length}
		<PartContract
			contract={part.contract}
			factory={part.category === 'Factories'}
			usedBy={part.usedBy}
		/>
	{/if}
	{#if !part.summary && !part.usedBy && !part.contract}<hx-p>No additional details published.</hx-p
		>{/if}
	{#each groups as group}
		{@const tab = group.id === 'c' ? 'Components' : 'Factories'}
		{#if group.count}
			<hx-section aria-label={group.title}>
				<hx-h3>{group.title}</hx-h3>
				<hx-p>{group.hint}</hx-p>
				{#each group.parts.slice(0, 4) as item}
					<hx-button type="button" onclick={() => browse?.(part.id, tab, item.id)}
						>{item.name}</hx-button
					>
				{/each}
				{#if group.count > 4}
					<hx-button type="button" onclick={() => browse?.(part.id, tab)}
						>See all {group.count}</hx-button
					>
				{/if}
			</hx-section>
		{/if}
	{/each}
	{#if review}<hx-button type="button" onclick={review}>Open prototype</hx-button>{/if}
</hx-details>

<style>
	section {
		margin-top: 16px;
	}
	section button {
		margin-right: 6px;
	}
	.queued {
		color: var(--oh-warn);
	}
	button {
		font: inherit;
		background: var(--oh-line);
		color: inherit;
		min-height: 44px;
		padding: 0 16px;
		border: 0;
		border-radius: 24px;
		margin-top: 8px;
		cursor: pointer;
	}
	details {
		overflow-wrap: anywhere;
		min-width: 0;
	}
	summary {
		cursor: pointer;
		display: grid;
		gap: 6px;
	}
	img {
		width: 100%;
		aspect-ratio: 16/10;
		object-fit: contain;
		background: #191919;
		border-radius: 10px;
	}
	.tags {
		display: flex;
		justify-content: space-between;
		gap: 8px;
		flex-wrap: wrap;
	}
	.tags span {
		background: var(--oh-line);
		font-size: 12px;
		padding: 3px 8px;
		border-radius: 16px;
	}
	details p {
		margin-top: 10px;
	}
</style>
