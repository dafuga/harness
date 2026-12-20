<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import { watchThumbnail } from '$reports/lib/projects-sessions/hub-home/nativeProjectCatalog';
	import ImageCard from './ImageCard.svelte';
	import type { ImageCardItem } from './ImageCard.types';
	import PartContract from './PartContract.svelte';
	import StatusLabel from './StatusLabel.svelte';
	import type { ProjectPart } from '$reports/lib/projects-sessions/hub-home/ProjectsFactory';
	import { publishedGroups } from '$reports/lib/projects-sessions/hub-home/pageContracts';
	import { formatPartRevision } from '$reports/lib/projects-sessions/hub-home/partHistory';
	let {
		part,
		selected = false,
		onOpen,
		review,
		browse
	}: {
		part: ProjectPart;
		selected?: boolean;
		onOpen?: (trigger: HTMLElement) => void;
		review?: () => void;
		browse?: (page: string, tab: ProjectPart['category'], query?: string) => void;
	} = $props();
	const groups = $derived(browse && part.category === 'Pages' ? publishedGroups(part.id) : []);
	const kindLabel = $derived(
		part.category === 'Factories' ? 'Factory' : part.category.slice(0, -1)
	);
	const queued = $derived(Math.max(0, Math.trunc(Number(part.work?.queued) || 0)));
	const running = $derived(Math.max(0, Math.trunc(Number(part.work?.running) || 0)));
	let preview = $state<string>();
	$effect(() => watchThumbnail(part, (value) => (preview = value)));
	const image = $derived(part.image ?? preview);
	const showImage = $derived(part.category !== 'Factories' && Boolean(image));
	const revision = $derived(formatPartRevision(part));
	function inspect(_image: ImageCardItem, trigger: HTMLElement): boolean {
		onOpen?.(trigger);
		return Boolean(onOpen);
	}
</script>

{#snippet face()}
	<hx-span class="tags">
		<hx-span class="kind-group">
			<hx-span class="kind-pill">{kindLabel}</hx-span>
			<StatusLabel state={part.status} />
		</hx-span>
		{#if queued}<hx-span class="queued">{queued} queued</hx-span>{/if}
	</hx-span>
	<hx-strong class="title">{part.title}</hx-strong>
	<hx-span class="sub mono">{part.id}</hx-span>
	{#if revision}<hx-span class="sub mono rev">{revision}</hx-span>{/if}
	{#if part.category === 'Factories' && part.summary}
		<hx-span class="sub summary">{part.summary}</hx-span>
	{/if}
	{#if running}
		<hx-span class="running"
			><hx-span class="dot info" aria-hidden="true"></hx-span>{running} running now</hx-span
		>
	{/if}
{/snippet}

<hx-article
	class="oh-group part-card"
	class:sel={Boolean(onOpen && selected)}
	data-part="PartCard"
	data-harness-component="part-card"
>
	{#if showImage}
		<hx-div class="pc-media">
			<ImageCard src={image} alt={'Picture of ' + part.title} onInspect={inspect} />
		</hx-div>
	{/if}
	{#if onOpen}
		<hx-button
			type="button"
			class="pc-open"
			aria-haspopup="dialog"
			onclick={(event: MouseEvent) => onOpen(event.currentTarget as HTMLElement)}
		>
			{@render face()}
		</hx-button>
	{:else}
		<hx-details>
			<hx-summary>{@render face()}</hx-summary>
			{#if part.summary}<hx-p>{part.summary}</hx-p>{/if}
			{#if part.contract || part.usedBy !== undefined}
				<PartContract
					contract={part.contract}
					factory={part.category === 'Factories'}
					usedBy={part.usedBy}
				/>
			{/if}
			{#if !part.summary && part.usedBy === undefined && !part.contract}
				<hx-p>No additional details published.</hx-p>
			{/if}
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
	{/if}
</hx-article>

<style>
	.part-card {
		overflow-wrap: anywhere;
		min-width: 0;
	}
	.part-card.sel {
		border-color: var(--oh-warn);
		background: color-mix(in srgb, var(--oh-warn) 6%, var(--oh-card));
	}
	.pc-media {
		margin-bottom: 10px;
	}
	.pc-media :global(.ic-card) {
		padding: 0;
		border: 0;
		background: transparent;
	}
	.pc-media :global(.ic-img) {
		aspect-ratio: 16 / 10;
		object-fit: contain;
		background: #191919;
		border-radius: 10px;
		border-color: var(--oh-line);
	}
	.pc-open,
	summary {
		all: unset;
		box-sizing: border-box;
		cursor: pointer;
		display: grid;
		gap: 6px;
		width: 100%;
		text-align: left;
	}
	.pc-open:focus-visible,
	summary:focus-visible {
		outline: 2px solid #f3c33b;
		outline-offset: 2px;
		border-radius: 8px;
	}
	.tags,
	.kind-group,
	.running {
		display: flex;
		align-items: center;
		gap: 6px;
		flex-wrap: wrap;
	}
	.tags {
		justify-content: space-between;
	}
	.kind-pill,
	.queued {
		font-size: 12px;
		font-weight: 600;
		padding: 2px 9px;
		border-radius: 99px;
		background: var(--oh-line);
	}
	.queued {
		color: #f3c33b;
		background: color-mix(in srgb, #f3c33b 14%, transparent);
	}
	.title {
		font-size: 16px;
		font-weight: 650;
		line-height: 1.3;
	}
	.mono {
		font-family: ui-monospace, Menlo, monospace;
		font-size: 12.5px;
	}
	.running {
		margin-top: 4px;
		font-size: 13px;
		color: var(--oh-muted);
	}
	.dot {
		width: 8px;
		height: 8px;
		border-radius: 50%;
		background: var(--oh-info);
	}
	details section,
	details p {
		margin-top: 12px;
	}
	details button {
		font: inherit;
		background: var(--oh-line);
		color: inherit;
		min-height: 44px;
		padding: 0 16px;
		border: 0;
		border-radius: 24px;
		margin: 8px 6px 0 0;
		cursor: pointer;
	}
</style>
