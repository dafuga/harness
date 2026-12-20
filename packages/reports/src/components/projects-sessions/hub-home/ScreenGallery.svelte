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
		previous
	}: {
		pictures: readonly Picture[];
		open?: (picture: Picture) => void;
		next?: (picture: Picture) => void;
		previous?: (picture: Picture) => void;
	} = $props();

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
</script>

{#if pictures.length}
	<hx-div
		class="screen-gallery"
		data-part="ScreenGallery"
		data-harness-component="screen-gallery"
		data-field="pictures"
	>
		<ImageCard
			title="Screenshots"
			images={resolved.items}
			unavailableMessage="Screenshots unavailable."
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
</style>
