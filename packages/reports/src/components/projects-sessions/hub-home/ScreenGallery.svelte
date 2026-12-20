<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import Modal from '../../Modal.svelte';
	import ImageZoom from '../../shared-primitives/image-zoom/ImageZoom.svelte';
	import { trackerArtifactUrlSchema } from '../../../../../../src/utils/projects-sessions/trackerPlanning';
	type Picture = { url: string; label: string };
	let {
		pictures,
		open,
		next,
		previous
	}: {
		pictures: readonly Picture[];
		open?: (picture: Picture) => void;
		next?: (picture: Picture) => void;
		previous?: (picture: Picture) => void;
	} = $props();
	let selected = $state<string>();
	const images = $derived(
		Array.from(
			new Map(
				pictures
					.filter((p) => trackerArtifactUrlSchema.safeParse(p.url).success)
					.map((p) => [p.url, p])
			).values()
		)
	);
	const index = $derived(images.findIndex((p) => p.url === selected));
	const current = $derived(images[index]);
	function choose(i: number, notify?: (picture: Picture) => void) {
		const image = images[i];
		if (!image) return;
		selected = image.url;
		notify?.(image);
	}
	function keys(event: KeyboardEvent) {
		if (!current || event.defaultPrevented || event.altKey || event.metaKey || event.ctrlKey)
			return;
		if (event.key === 'ArrowLeft') choose(index - 1, previous);
		if (event.key === 'ArrowRight') choose(index + 1, next);
	}
	$effect(() => {
		if (selected && !current) selected = undefined;
	});
</script>

<svelte:window onkeydown={keys} />
{#if images.length}
	<hx-section
		class="gallery"
		data-part="ScreenGallery"
		data-harness-component="screen-gallery"
		aria-label="Screenshots"
	>
		<hx-h3>Screenshots <hx-span>{images.length}</hx-span></hx-h3>
		<hx-div class="shots" data-field="pictures">
			{#each images as image, i (image.url)}
				<hx-button
					type="button"
					data-action="open"
					aria-label={'Open screenshot: ' + image.label}
					onclick={() => choose(i, open)}
				>
					<hx-img
						loading="lazy"
						src={image.url}
						referrerpolicy="no-referrer"
						alt={'Screenshot of ' + image.label}
					/>
					{image.label}
				</hx-button>
			{/each}
		</hx-div>
	</hx-section>
{:else if pictures.length}
	<hx-p role="status">Screenshots unavailable.</hx-p>
{/if}
{#if current}
	<Modal isOpen title={current.label} variant="lightbox" onClose={() => (selected = undefined)}>
		{#key current.url}<ImageZoom src={current.url} alt={current.label} />{/key}
		{#snippet footer()}
			<hx-div class="nav">
				<hx-button
					type="button"
					data-action="previous"
					disabled={index === 0}
					onclick={() => choose(index - 1, previous)}>Previous</hx-button
				>
				<hx-span aria-live="polite">{index + 1} of {images.length}</hx-span>
				<hx-button
					type="button"
					data-action="next"
					disabled={index + 1 === images.length}
					onclick={() => choose(index + 1, next)}>Next</hx-button
				>
			</hx-div>
		{/snippet}
	</Modal>
{/if}

<style>
	.gallery {
		display: grid;
		gap: 10px;
		padding: 14px;
		border-radius: 16px;
		border: 1px solid var(--line, var(--hx-color-border));
		background: var(--surface, var(--hx-color-surface));
	}
	h3,
	.nav {
		display: flex;
		align-items: center;
		justify-content: space-between;
		font-size: 14.5px;
		margin: 0;
	}
	h3 span {
		color: var(--hx-color-text-muted);
		font-weight: 400;
	}
	.shots {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 12px;
	}
	button {
		display: grid;
		gap: 7px;
		text-align: left;
		cursor: pointer;
		background: none;
		padding: 0;
		color: inherit;
		border: 0;
		font: 600 13px/1.5 system-ui;
		overflow-wrap: anywhere;
		align-content: start;
	}
	img {
		box-sizing: border-box;
		display: block;
		width: 100%;
		aspect-ratio: 1.6;
		object-fit: contain;
		background: var(--bg, var(--hx-color-background));
		border: 1px solid var(--hx-color-border);
		border-radius: 10px;
	}
	.nav button {
		min-height: 44px;
		padding: 12px 16px;
	}
	button:disabled {
		opacity: 0.5;
		cursor: default;
	}
</style>
