<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import ImageCard from './ImageCard.svelte';
	import type { ImageCardItem } from './ImageCard.types';
	import { safeImageUrl } from './imageCardUrl';
	import { trackerArtifactUrlSchema } from '../../../../../../src/utils/projects-sessions/trackerPlanning';

	type Picture = { url: string; label: string };
	let {
		pictures,
		open,
		next,
		previous,
		inspect
	}: {
		pictures: readonly Picture[];
		open?: (picture: Picture) => void;
		next?: (picture: Picture) => void;
		previous?: (picture: Picture) => void;
		/** Handles a tap by inspecting the picture's part; return true to skip the zoom. */
		inspect?: (picture: Picture) => boolean;
	} = $props();
	let labels = $state(true);

	const resolved = $derived.by(() => {
		const bySrc = new Map<string, Picture>();
		const items: ImageCardItem[] = [];
		for (const picture of pictures) {
			if (!trackerArtifactUrlSchema.safeParse(picture.url).success) continue;
			const src = safeImageUrl(picture.url);
			if (!src || bySrc.has(src)) continue;
			bySrc.set(src, picture);
			items.push({ src, alt: `Screenshot of ${picture.label}`, label: picture.label });
		}
		return { bySrc, items };
	});

	function forward(notify?: (picture: Picture) => void) {
		if (!notify) return undefined;
		return (image: ImageCardItem) => {
			const picture = resolved.bySrc.get(image.src);
			if (picture) notify(picture);
		};
	}

	function forwardInspect(image: ImageCardItem): boolean {
		const picture = resolved.bySrc.get(image.src);
		return picture ? (inspect?.(picture) ?? false) : false;
	}
</script>

{#if pictures.length}
	<hx-div
		class="screen-gallery"
		data-part="ScreenGallery"
		data-harness-component="screen-gallery"
		data-field="pictures"
	>
		<hx-div class="sg-head">
			<hx-button
				type="button"
				class="sg-toggle"
				aria-pressed={labels}
				onclick={() => (labels = !labels)}>Labels</hx-button
			>
		</hx-div>
		<ImageCard
			title="Screenshots"
			images={resolved.items}
			unavailableMessage="Screenshots unavailable."
			showLabels={labels}
			onInspect={forwardInspect}
			open={forward(open)}
			next={forward(next)}
			previous={forward(previous)}
		/>
	</hx-div>
{/if}

<style>
	.screen-gallery {
		display: block;
		min-width: 0;
		max-width: 100%;
	}
	.sg-head {
		display: flex;
		margin-bottom: var(--hx-space-8);
	}
	.sg-toggle {
		min-height: 44px;
		padding: 0 var(--hx-space-14);
		border: var(--hx-border-thin) solid var(--hx-color-border);
		border-radius: var(--hx-radius-pill);
		background: var(--hx-color-surface-raised);
		color: var(--hx-color-text);
		font: inherit;
		font-size: var(--hx-type-size-sm);
		font-weight: var(--hx-style-weight-semibold);
		cursor: pointer;
	}
	.sg-toggle[aria-pressed='true'] {
		border-color: var(--hx-color-border-strong);
	}
	.sg-toggle:focus-visible {
		outline: var(--hx-border-thick) solid var(--hx-color-primary);
		outline-offset: var(--hx-space-2);
	}
</style>
