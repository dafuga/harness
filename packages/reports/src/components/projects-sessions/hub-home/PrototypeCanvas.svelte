<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import type {
		Review,
		ReviewTarget
	} from '$reports/lib/projects-sessions/hub-home/prototypeReview.types';
	let {
		review,
		title,
		index,
		target,
		pick,
		change,
		sending
	}: {
		review: Review;
		title: string;
		index: number;
		target?: ReviewTarget;
		pick: (target: ReviewTarget) => void;
		change: (index: number) => void;
		sending: boolean;
	} = $props();
	let image = $derived(review.images[index]);
	let region = $derived(
		target?.imageSha256 === image?.sha256 &&
			target?.state === image?.state &&
			target?.viewport === image?.viewport
			? target?.region
			: undefined
	);
	function mark(x: number, y: number) {
		if (!image || sending || !review.canTarget) return;
		pick({
			imageSha256: image.sha256,
			state: image.state,
			viewport: image.viewport,
			region: {
				x: Math.min(0.9, Math.max(0, x - 0.05)),
				y: Math.min(0.9, Math.max(0, y - 0.05)),
				width: 0.1,
				height: 0.1
			}
		});
	}
	function point(event: MouseEvent) {
		const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
		if (!event.detail) return mark((region?.x ?? 0.45) + 0.05, (region?.y ?? 0.45) + 0.05);
		mark((event.clientX - rect.left) / rect.width, (event.clientY - rect.top) / rect.height);
	}
	function move(event: KeyboardEvent) {
		const dx = Number(event.key === 'ArrowRight') - Number(event.key === 'ArrowLeft');
		const dy = Number(event.key === 'ArrowDown') - Number(event.key === 'ArrowUp');
		if (!dx && !dy) return;
		event.preventDefault();
		mark((region?.x ?? 0.45) + 0.05 + dx * 0.05, (region?.y ?? 0.45) + 0.05 + dy * 0.05);
	}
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

<hx-div data-harness-component="prototype-canvas">
	{#if review.images.length > 1}
		<hx-div class="screens">
			{#each review.images as image, i}
				<hx-button
					type="button"
					aria-pressed={index === i}
					disabled={sending}
					onclick={() => change(i)}>{image.state} · {image.viewport}</hx-button
				>
			{/each}
		</hx-div>
	{/if}
	{#if !review.images.length}<hx-p>No design images published.</hx-p>
	{:else if failed}<hx-p role="alert">This image is unavailable.</hx-p>
	{:else if src}
		{#snippet picture()}
			<hx-img
				{src}
				alt={title + ' · ' + image.state}
				draggable="false"
				onerror={() => (failed = true)}
			/>
			{#if region}
				<hx-span
					class="region"
					style:left={region.x * 100 + '%'}
					style:top={region.y * 100 + '%'}
					style:width={region.width * 100 + '%'}
					style:height={region.height * 100 + '%'}
				></hx-span>
			{/if}
		{/snippet}
		{#if review.canTarget}
			<hx-p>Select a spot to comment. Use arrow keys to adjust.</hx-p>
			<hx-button
				class="picture"
				type="button"
				disabled={sending}
				aria-label={'Select a spot on ' + image.state + ' · ' + image.viewport}
				onclick={point}
				onkeydown={move}
			>
				{@render picture()}
			</hx-button>
		{:else}
			<hx-div class="picture">{@render picture()}</hx-div>
		{/if}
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
	.picture {
		position: relative;
		display: block;
		width: fit-content;
		max-width: 100%;
		margin: auto;
		padding: 0;
		border-radius: 0;
		min-height: 0;
		background: transparent;
	}
	button.picture {
		cursor: crosshair;
	}
	.region {
		position: absolute;
		pointer-events: none;
		box-sizing: border-box;
		border: medium solid var(--oh-warn);
		outline: thin solid var(--oh-card);
	}
	img {
		display: block;
		max-width: 100%;
		margin: auto;
		height: auto;
	}
</style>
