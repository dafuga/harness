<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import type { Review } from '$reports/lib/projects-sessions/hub-home/prototypeReview.types';
	let { review, title }: { review: Review; title: string } = $props();
	let index = $state(0);
	let src = $state('');
	let failed = $state(false);
	function release(url: string) {
		if (url.startsWith('blob:')) URL.revokeObjectURL(url);
	}
	$effect(() => {
		const image = review.images[index];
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

<hx-div data-part="PrototypeCanvas" data-harness-component="prototype-canvas">
	{#if review.images.length > 1}
		<hx-div class="screens">
			{#each review.images as image, i}
				<hx-button type="button" aria-pressed={index === i} onclick={() => (index = i)}
					>{image.state} · {image.viewport}</hx-button
				>
			{/each}
		</hx-div>
	{/if}
	{#if !review.images.length}<hx-p>No design images published.</hx-p>
	{:else if failed}<hx-p role="alert">This image is unavailable.</hx-p>
	{:else if src}<hx-img
			{src}
			alt={title + ' · ' + review.images[index].state}
			onerror={() => (failed = true)}
		/>
	{:else}<hx-p role="status">Loading image…</hx-p>{/if}
</hx-div>

<style>
	.screens {
		display: flex;
		gap: 6px;
		overflow-x: auto;
		padding: 6px;
	}
	button {
		min-height: 44px;
		white-space: nowrap;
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
