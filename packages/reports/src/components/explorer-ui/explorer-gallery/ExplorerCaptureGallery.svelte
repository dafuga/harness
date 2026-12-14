<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import { tick } from 'svelte';
	import type {
		ExplorerCaptureGalleryProps,
		ExplorerGalleryItem
	} from './explorerCaptureGallery.types';
	import { formatGalleryCaption, groupGalleryByState } from './explorerCaptureGallery';
	import Card from '../explorer-kit/Card.svelte';
	import EmptyState from '../explorer-kit/EmptyState.svelte';
	import Pill from '../explorer-kit/Pill.svelte';
	import ExplorerCaptureLightbox from './ExplorerCaptureLightbox.svelte';

	type ShownItem = Extract<ExplorerGalleryItem, { missing: false }>;

	let {
		title,
		counts,
		items,
		selectedId = $bindable<string | null>(null)
	}: ExplorerCaptureGalleryProps = $props();

	const headingId = $props.id();
	let triggerElement = $state<HTMLElement | null>(null);

	const groups = $derived(groupGalleryByState(items));
	const shown = $derived(items.filter((item): item is ShownItem => !item.missing));
	const selected = $derived(
		selectedId ? (shown.find((item) => item.id === selectedId) ?? null) : null
	);
	const countLabels = $derived(
		[
			counts?.pages !== undefined ? `${counts.pages} pages` : null,
			counts?.components !== undefined ? `${counts.components} components` : null,
			counts?.factories !== undefined ? `${counts.factories} factories` : null
		].filter((entry): entry is string => entry !== null)
	);

	function openLightbox(id: string, trigger: HTMLElement) {
		triggerElement = trigger;
		selectedId = id;
	}

	async function closeLightbox() {
		const target = triggerElement;
		selectedId = null;
		triggerElement = null;
		await tick();
		if (target?.isConnected) target.focus();
	}
</script>

<Card
	as="section"
	tone="ex-gallery"
	labelledby={title ? headingId : undefined}
	label={title ? undefined : 'TestFactory capture gallery'}
	component="explorer-capture-gallery"
>
	{#if title || countLabels.length}
		<hx-header class="ex-gallery-head">
			{#if title}
				<hx-h2 id={headingId}>{title}</hx-h2>
			{/if}
			{#if countLabels.length}
				<hx-ul class="ex-gallery-counts" aria-label="Catalog counts">
					{#each countLabels as label (label)}
						<Pill as="li">{label}</Pill>
					{/each}
				</hx-ul>
			{/if}
		</hx-header>
	{/if}

	{#if groups.length === 0}
		<EmptyState>No TestFactory captures or states recorded.</EmptyState>
	{:else}
		<hx-div class="ex-gallery-states">
			{#each groups as group (group.state)}
				<hx-section class="ex-gallery-state" aria-label={group.stateTitle}>
					<hx-h3 class="ex-gallery-state-title">{group.stateTitle}</hx-h3>
					<hx-div class="ex-gallery-grid">
						{#each group.items as item (item.id)}
							<hx-figure class="ex-gallery-slot" aria-label={`${item.stateTitle} · ${item.device}`}>
								<hx-div class="ex-gallery-slot-head">
									<Pill>{item.device}</Pill>
								</hx-div>
								{#if !item.missing}
									<hx-button
										type="button"
										class="ex-gallery-shot"
										aria-pressed={selected?.id === item.id}
										aria-label={`Open ${item.stateTitle} at ${item.device} (${formatGalleryCaption(item.caption)})`}
										onclick={(event) => openLightbox(item.id, event.currentTarget)}
									>
										<hx-img
											src={item.url}
											alt={`${item.stateTitle} at ${item.device}`}
											loading="lazy"
										/>
									</hx-button>
									<hx-figcaption class="ex-gallery-caption">{formatGalleryCaption(item.caption)}</hx-figcaption>
								{:else}
									<EmptyState as="p" className="ex-empty ex-gallery-missing" role="note">
										{item.note}
									</EmptyState>
								{/if}
							</hx-figure>
						{/each}
					</hx-div>
				</hx-section>
			{/each}
		</hx-div>
	{/if}
</Card>

<ExplorerCaptureLightbox
	{items}
	{selected}
	onClose={closeLightbox}
	onSelect={(id) => (selectedId = id)}
/>

<style>
	.ex-gallery-head {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--hx-space-10) var(--hx-space-14);
	}
	.ex-gallery-counts {
		display: flex;
		flex-wrap: wrap;
		gap: var(--hx-space-8);
		margin: 0;
		padding: 0;
		list-style: none;
	}
	.ex-gallery-states {
		display: grid;
		gap: var(--hx-space-18);
		min-width: 0;
	}
	.ex-gallery-state {
		display: grid;
		gap: var(--hx-space-10);
		min-width: 0;
	}
	.ex-gallery-state-title {
		margin: 0;
	}
	.ex-gallery-grid {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 220px), 1fr));
		gap: var(--hx-space-12);
		min-width: 0;
	}
	.ex-gallery-slot {
		display: grid;
		gap: var(--hx-space-8);
		align-content: start;
		min-width: 0;
		margin: 0;
		padding: var(--hx-space-12);
		border: var(--hx-border-thin) solid var(--hx-color-border);
		border-radius: var(--hx-radius-small);
		background: var(--hx-color-surface-raised);
	}
	.ex-gallery-slot-head {
		display: flex;
		align-items: center;
		gap: var(--hx-space-8);
	}
	.ex-gallery-shot {
		display: grid;
		place-items: center;
		width: 100%;
		min-height: 44px;
		aspect-ratio: 4 / 3;
		padding: var(--hx-space-8);
		border: var(--hx-border-thin) solid var(--hx-color-border);
		border-radius: var(--hx-radius-compact);
		background: var(--hx-color-surface);
		overflow: hidden;
		cursor: zoom-in;
	}
	.ex-gallery-shot[aria-pressed='true'] {
		border-color: var(--hx-color-primary);
		box-shadow: inset 0 0 0 var(--hx-border-thin) var(--hx-color-primary);
	}
	.ex-gallery-shot img {
		display: block;
		width: 100%;
		height: 100%;
		object-fit: contain;
	}
	.ex-gallery-caption {
		color: var(--hx-color-text-muted);
		font-size: var(--hx-type-size-sm);
		overflow-wrap: anywhere;
	}
	.ex-gallery-missing {
		margin: 0;
		color: var(--hx-color-text-muted);
		font-size: var(--hx-type-size-sm);
		overflow-wrap: anywhere;
	}
</style>
