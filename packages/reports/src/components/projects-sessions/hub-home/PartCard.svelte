<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import { watchThumbnail } from '$reports/lib/projects-sessions/hub-home/nativeProjectCatalog';
	import ImageCard from './ImageCard.svelte';
	import type { ImageCardItem } from './ImageCard.types';
	import PartCardMeta from './PartCardMeta.svelte';
	import PartContract from './PartContract.svelte';
	import StatusLabel from './StatusLabel.svelte';
	import type { BuildBadgeData } from './commitBuild.types';
	import type { PartCommitInfo } from './partCommitBuild.types';
	import type { TestStatusData } from './testRun.types';
	import type { ProjectPart } from '$reports/lib/projects-sessions/hub-home/ProjectsFactory';
	import { publishedGroups } from '$reports/lib/projects-sessions/hub-home/pageContracts';
	import { formatPartRevision } from '$reports/lib/projects-sessions/hub-home/partHistory';
	import './PartCard.css';

	let {
		part,
		selected = false,
		commit = null,
		build = null,
		test = null,
		onOpen,
		review,
		browse
	}: {
		part: ProjectPart;
		selected?: boolean;
		commit?: PartCommitInfo | null;
		build?: BuildBadgeData | null;
		test?: TestStatusData | null;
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
	<PartCardMeta {commit} {build} {test} {revision} />
	{#if part.category === 'Factories' && part.summary}
		<hx-span class="sub summary">{part.summary}</hx-span>
	{/if}
	{#if running}
		<hx-span class="running">
			<hx-span class="dot info" aria-hidden="true"></hx-span>{running} running now
		</hx-span>
	{/if}
{/snippet}

<hx-article
	class="oh-group part-card"
	class:sel={Boolean(onOpen && selected)}
	data-part="PartCard"
	data-harness-component="part-card"
>
	{#if showImage}
		<hx-div class="pc-media" class:pc-media-page={part.category === 'Pages'}>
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
