<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script module lang="ts">
	import { MediaQuery } from 'svelte/reactivity';
	import type { Review } from '$reports/lib/projects-sessions/hub-home/prototypeReview.types';
	export function createImageSelector() {
		const phone = new MediaQuery('(max-width: 719px)');
		const tablet = new MediaQuery('(min-width: 720px) and (max-width: 960px)');
		return (images: Review['images'], manual?: Review['images'][number]) => {
			if (images.length < 2) return images[0];
			const match =
				manual &&
				images.find(
					(image) =>
						image.viewport === manual.viewport &&
						image.state === manual.state &&
						image.option === manual.option &&
						image.sha256 === manual.sha256
				);
			if (match) return match;
			if (phone.current) return images.find((image) => image.viewport === 'phone') ?? images[0];
			if (tablet.current) return images.find((image) => image.viewport === 'tablet') ?? images[0];
			return images[0];
		};
	}
</script>

<script lang="ts">
	let {
		review,
		title,
		version,
		chosen = $bindable()
	}: {
		review: Review;
		title: string;
		version?: string;
		chosen?: Review['images'][number];
	} = $props();
	const sharedVersion = $derived(
		!!version && review.images.every((image) => image.state === version)
	);
	const selectImage = createImageSelector();
	const selected = $derived(selectImage(review.images, chosen));
	let src = $state('');
	let failed = $state(false);
	function release(url: string) {
		if (url.startsWith('blob:')) URL.revokeObjectURL(url);
	}
	$effect(() => {
		const image = selected;
		src = '';
		failed = false;
		if (!image) return;
		let active = true;
		let url = '';
		void review.image(image).then(
			(value) => {
				if (!active) return release(value);
				url = value;
				src = url;
			},
			() => {
				if (active) failed = true;
			}
		);
		return () => {
			active = false;
			release(url);
		};
	});
</script>

<hx-div data-harness-component="prototype-canvas">
	{#if review.images.length > 1}
		<hx-div class="screens">
			{#each review.images as image}
				<hx-button type="button" aria-pressed={selected === image} onclick={() => (chosen = image)}
					>{sharedVersion ? image.viewport : image.state + ' · ' + image.viewport}</hx-button
				>
			{/each}
		</hx-div>
	{/if}
	{#if !review.images.length}<hx-p>No design images published.</hx-p>
	{:else if failed}<hx-p role="alert">This image is unavailable.</hx-p>
	{:else if src && selected}<hx-img
			{src}
			alt={title + ' · ' + selected.state}
			onerror={() => (failed = true)}
		/>
	{:else}<hx-p role="status">Loading image…</hx-p>{/if}
</hx-div>

<style>
	.screens {
		display: flex;
		gap: 6px;
		flex-wrap: wrap;
		padding: 6px;
	}
	button {
		min-height: 44px;
		max-width: 100%;
		box-sizing: border-box;
		white-space: normal;
		overflow-wrap: anywhere;
		background: var(--oh-line);
		border: 0;
		color: inherit;
		font: inherit;
		border-radius: 24px;
		padding: 0 14px;
		cursor: pointer;
	}
	button[aria-pressed='true'] {
		color: var(--oh-warn);
	}
	img {
		display: block;
		max-width: 100%;
		margin: auto;
		height: auto;
	}
</style>
