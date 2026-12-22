<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<!-- @harness-uid u_imgcardsvel -->
<script lang="ts">
	import EmptyState from '../../explorer-ui/explorer-kit/EmptyState.svelte';
	import Modal from '../../shared-primitives/Modal.svelte';
	import ImageZoom from '../../shared-primitives/image-zoom/ImageZoom.svelte';
	import type { ImageCardItem, ImageCardProps } from './ImageCard.types';
	import { safeImageUrl } from './imageCardUrl';

	let {
		images = [],
		src = null,
		alt = '',
		title,
		caption,
		layout,
		unavailableMessage = 'Image unavailable.',
		maxWidth,
		open,
		next,
		previous,
		showLabels = true,
		onInspect
	}: ImageCardProps = $props();

	let selected = $state<string>();
	let failed = $state<string[]>([]);

	const validImages = $derived.by(() => {
		const raw: ImageCardItem[] = images.length
			? [...images]
			: src
				? [{ src, alt: alt || title || 'Image', caption }]
				: [];
		const unique = new Map<string, ImageCardItem>();
		for (const item of raw) {
			const clean = safeImageUrl(item.src);
			if (!clean || failed.includes(clean) || unique.has(clean)) continue;
			unique.set(clean, { ...item, src: clean, alt: item.alt || item.label || title || 'Image' });
		}
		return [...unique.values()];
	});

	const resolvedLayout = $derived(layout ?? (validImages.length > 1 ? 'grid' : 'single'));
	const index = $derived(validImages.findIndex((item) => item.src === selected));
	const current = $derived(validImages[index]);

	function choose(nextIndex: number, notify?: (image: ImageCardItem) => void): void {
		const image = validImages[nextIndex];
		if (!image) return;
		selected = image.src;
		notify?.(image);
	}

	function tap(image: ImageCardItem, index: number, event: MouseEvent): void {
		if (onInspect?.(image, event.currentTarget as HTMLElement)) return;
		choose(index, open);
	}

	function handleError(badSrc: string): void {
		if (!failed.includes(badSrc)) failed = [...failed, badSrc];
		if (selected === badSrc) selected = undefined;
	}

	function handleKeydown(event: KeyboardEvent): void {
		if (!current || event.defaultPrevented || event.altKey || event.metaKey || event.ctrlKey) {
			return;
		}
		if (event.key === 'ArrowLeft') choose(index - 1, previous);
		if (event.key === 'ArrowRight') choose(index + 1, next);
	}

	$effect(() => {
		if (selected && !current) selected = undefined;
	});
</script>

<svelte:window onkeydown={handleKeydown} />

<hx-section
	class="ic-card"
	data-part="ImageCard"
	data-harness-component="image-card"
	data-state={validImages.length ? 'ready' : 'unavailable'}
	data-layout={resolvedLayout}
	aria-label={title ?? (validImages.length === 1 ? validImages[0].alt : 'Images')}
>
	{#if title}
		<hx-header class="ic-head">
			<hx-h3 class="ic-title">{title}</hx-h3>
			{#if validImages.length > 1}
				<hx-span class="ic-count">{validImages.length}</hx-span>
			{/if}
		</hx-header>
	{/if}

	{#if validImages.length}
		<hx-div class="ic-items" data-field="images" data-layout={resolvedLayout}>
			{#each validImages as image, itemIndex (image.src)}
				{@const itemCaption = image.caption ?? (validImages.length === 1 ? caption : undefined)}
				<hx-figure
					class="ic-figure"
					style:max-width={resolvedLayout === 'single' ? maxWidth : null}
				>
					<hx-button
						type="button"
						class="ic-trigger"
						data-action="open"
						aria-label={`Open image: ${image.label ?? image.alt}`}
						onclick={(event: MouseEvent) => tap(image, itemIndex, event)}
					>
						<hx-img
							class="ic-img"
							src={image.src}
							alt={image.alt}
							loading="lazy"
							referrerpolicy="no-referrer"
							onerror={() => handleError(image.src)}
						/>
						{#if image.label && showLabels}
							<hx-span class="ic-label">{image.label}</hx-span>
						{/if}
					</hx-button>
					{#if itemCaption}
						<hx-figcaption class="ic-caption">{itemCaption}</hx-figcaption>
					{/if}
				</hx-figure>
			{/each}
		</hx-div>
		{#if validImages.length > 1 && caption}
			<hx-p class="ic-caption">{caption}</hx-p>
		{/if}
	{:else}
		<EmptyState role="status" className="ic-empty" component="image-card-unavailable">
			{unavailableMessage}
		</EmptyState>
	{/if}
</hx-section>

{#if current}
	<Modal
		isOpen
		title={current.label ?? title ?? current.alt}
		variant="lightbox"
		onClose={() => (selected = undefined)}
	>
		{#key current.src}
			<ImageZoom src={current.src} alt={current.alt} />
		{/key}
		{#snippet footer()}
			{#if current.caption}
				<hx-p class="ic-modal-caption">{current.caption}</hx-p>
			{/if}
			{#if validImages.length > 1}
				<hx-div class="ic-nav">
					<hx-button
						type="button"
						class="ic-nav-btn"
						data-action="previous"
						disabled={index <= 0}
						onclick={() => choose(index - 1, previous)}>Previous</hx-button
					>
					<hx-span aria-live="polite">{index + 1} of {validImages.length}</hx-span>
					<hx-button
						type="button"
						class="ic-nav-btn"
						data-action="next"
						disabled={index + 1 >= validImages.length}
						onclick={() => choose(index + 1, next)}>Next</hx-button
					>
				</hx-div>
			{/if}
		{/snippet}
	</Modal>
{/if}

<style>
	.ic-card {
		display: grid;
		gap: var(--hx-space-10);
		min-width: 0;
		max-width: 100%;
		padding: var(--hx-space-12);
		border: var(--hx-border-thin) solid var(--hx-color-border);
		border-radius: var(--hx-radius-large);
		background: var(--hx-color-surface-raised);
		color: var(--hx-color-text);
	}
	.ic-head,
	.ic-nav {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--hx-space-8);
		font-size: var(--hx-type-size-sm);
	}
	.ic-title {
		margin: 0;
		font-size: var(--hx-type-size-sm);
		font-weight: var(--hx-style-weight-semibold);
	}
	.ic-count,
	.ic-caption,
	.ic-modal-caption {
		margin: 0;
		color: var(--hx-color-text-muted);
		font-size: var(--hx-type-size-xs);
		overflow-wrap: anywhere;
	}
	.ic-items {
		display: grid;
		gap: var(--hx-space-12);
		min-width: 0;
	}
	.ic-items[data-layout='grid'] {
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 10rem), 1fr));
	}
	.ic-items[data-layout='list'] {
		grid-template-columns: 1fr;
	}
	.ic-figure {
		display: grid;
		gap: var(--hx-space-6);
		min-width: 0;
		margin: 0;
	}
	.ic-trigger {
		display: grid;
		gap: var(--hx-space-6);
		width: 100%;
		padding: 0;
		border: 0;
		border-radius: var(--hx-radius-control);
		background: transparent;
		color: inherit;
		text-align: left;
		cursor: pointer;
	}
	.ic-trigger:focus-visible,
	.ic-nav-btn:focus-visible {
		outline: var(--hx-border-thick) solid var(--hx-color-primary);
		outline-offset: var(--hx-space-2);
	}
	.ic-img {
		box-sizing: border-box;
		display: block;
		width: 100%;
		height: auto;
		max-height: 28rem;
		object-fit: contain;
		border: var(--hx-border-thin) solid var(--hx-color-border-strong);
		border-radius: var(--hx-radius-control);
		background: var(--hx-color-background);
	}
	.ic-items[data-layout='grid'] .ic-img {
		aspect-ratio: 1.4;
	}
	.ic-label {
		font-size: var(--hx-type-size-xs);
		font-weight: var(--hx-style-weight-semibold);
		overflow-wrap: anywhere;
	}
	.ic-nav-btn {
		min-height: 2.75rem;
		padding: var(--hx-space-8) var(--hx-space-12);
		border: var(--hx-border-thin) solid var(--hx-color-border-strong);
		border-radius: var(--hx-radius-control);
		background: var(--hx-color-surface);
		color: var(--hx-color-text);
		font: inherit;
		cursor: pointer;
	}
	.ic-nav-btn:disabled {
		opacity: var(--hx-opacity-half);
		cursor: default;
	}
	.ic-card :global(.ic-empty) {
		margin: 0;
		color: var(--hx-color-text-muted);
		font-size: var(--hx-type-size-xs);
	}
</style>
