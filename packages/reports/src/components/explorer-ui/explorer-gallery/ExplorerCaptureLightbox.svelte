<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import type { ExplorerGalleryItem } from './explorerCaptureGallery.types';
	import { moveGallerySelection } from './explorerCaptureGallery';
	import ImageZoom from '../../shared-primitives/image-zoom/ImageZoom.svelte';
	import Modal from '../../shared-primitives/Modal.svelte';

	type ShownItem = Extract<ExplorerGalleryItem, { missing: false }>;

	let {
		items,
		selected,
		onClose,
		onSelect
	}: {
		items: readonly ExplorerGalleryItem[];
		selected: ShownItem | null;
		onClose: () => void;
		onSelect: (id: string) => void;
	} = $props();

	const shown = $derived(items.filter((item): item is ShownItem => !item.missing));
	const currentIndex = $derived(
		selected ? shown.findIndex((item) => item.id === selected.id) : -1
	);
	const canStep = $derived(shown.length > 1 && currentIndex >= 0);

	function step(offset: number) {
		if (!selected || !canStep) return;
		const nextId = moveGallerySelection(items, selected.id, offset);
		if (nextId) onSelect(nextId);
	}

	function handleKeydown(event: KeyboardEvent) {
		if (!selected) return;
		if (event.key === 'ArrowRight') {
			event.preventDefault();
			step(1);
		} else if (event.key === 'ArrowLeft') {
			event.preventDefault();
			step(-1);
		}
	}
</script>

<svelte:window onkeydown={handleKeydown} />

{#if selected}
	<Modal
		open={true}
		title={`${selected.stateTitle} · ${selected.device}`}
		variant="lightbox"
		{onClose}
	>
		<hx-div class="ex-gallery-lightbox" data-harness-component="explorer-capture-lightbox">
			<hx-div class="ex-gallery-lightbox-bar" role="toolbar" aria-label="Capture navigation">
				<hx-button
					type="button"
					class="ex-gallery-nav"
					disabled={!canStep}
					onclick={() => step(-1)}
					aria-label="Previous capture">Previous capture</hx-button
				>
				<hx-button
					type="button"
					class="ex-gallery-nav"
					disabled={!canStep}
					onclick={() => step(1)}
					aria-label="Next capture">Next capture</hx-button
				>
				<hx-span class="ex-gallery-position" role="status">
					{currentIndex + 1} of {shown.length}
				</hx-span>
			</hx-div>
			<hx-figure class="ex-gallery-lightbox-figure">
				<ImageZoom src={selected.url} alt={`${selected.stateTitle} at ${selected.device}`} />
				<hx-figcaption class="ex-gallery-lightbox-caption">
					<hx-p>{selected.caption}</hx-p>
					<hx-p class="ex-gallery-lightbox-meta">
						Build: <hx-span class="ex-mono">{selected.build}</hx-span> · Time:
						<hx-span class="ex-mono">{selected.capturedAt}</hx-span>
					</hx-p>
				</hx-figcaption>
			</hx-figure>
		</hx-div>
	</Modal>
{/if}

<style>
	.ex-gallery-lightbox {
		display: flex;
		flex-direction: column;
		gap: var(--hx-space-12);
		height: 100%;
		min-height: 0;
		padding: var(--hx-space-12) var(--hx-space-16) var(--hx-space-16);
		box-sizing: border-box;
	}
	.ex-gallery-lightbox-bar {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--hx-space-8);
		flex: none;
	}
	.ex-gallery-nav {
		min-height: 44px;
		padding: 0 var(--hx-space-14);
		border: var(--hx-border-thin) solid var(--hx-color-border-strong);
		border-radius: var(--hx-radius-small);
		background: var(--hx-color-surface-raised);
		color: var(--hx-color-text);
		font: inherit;
		cursor: pointer;
	}
	.ex-gallery-nav:disabled {
		opacity: var(--hx-opacity-disabled);
		cursor: not-allowed;
	}
	.ex-gallery-position {
		margin-inline-start: auto;
		color: var(--hx-color-text-muted);
		font-size: var(--hx-type-size-sm);
	}
	.ex-gallery-lightbox-figure {
		display: flex;
		flex-direction: column;
		gap: var(--hx-space-10);
		flex: 1 1 0;
		min-height: 0;
		margin: 0;
	}
	.ex-gallery-lightbox-figure :global(.zoom) {
		flex: 1 1 0;
		min-height: 0;
	}
	.ex-gallery-lightbox-caption {
		display: grid;
		gap: var(--hx-space-4);
		flex: none;
		color: var(--hx-color-text);
		font-size: var(--hx-type-size-sm);
	}
	.ex-gallery-lightbox-caption p {
		margin: 0;
	}
	.ex-gallery-lightbox-meta {
		color: var(--hx-color-text-muted);
		overflow-wrap: anywhere;
	}
</style>
