<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import type { Review } from '$reports/lib/projects-sessions/hub-home/prototypeReview.types';
	const PROTOTYPE_CSP =
		"default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data: blob:; media-src data: blob:; connect-src 'none'; frame-src 'none'; child-src 'none'; worker-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'";
	let { review, title }: { review: Review; title: string } = $props();
	let index = $state(0);
	let src = $state('');
	let failed = $state(false);
	function sandboxDocument(html: string): string {
		const meta = `<meta http-equiv="Content-Security-Policy" content="${PROTOTYPE_CSP}">`;
		const trimmed = html.replace(/^\uFEFF?\s*/, '');
		const match = /^<!doctype[^>]*>/i.exec(trimmed);
		if (match) return match[0] + meta + trimmed.slice(match[0].length);
		return '<!doctype html>' + meta + trimmed;
	}
	const srcdoc = $derived(review.html ? sandboxDocument(review.html) : undefined);
	function release(url: string) {
		if (url.startsWith('blob:')) URL.revokeObjectURL(url);
	}
	$effect(() => {
		if (review.html) {
			src = '';
			failed = false;
			return;
		}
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
	{#if srcdoc}
		<hx-iframe {title} sandbox="allow-scripts" referrerpolicy="no-referrer" {srcdoc}></hx-iframe>
	{:else}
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
	{/if}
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
	iframe {
		display: block;
		width: 100%;
		min-height: 70dvh;
		border: 0;
		background: var(--oh-card);
	}
	img {
		display: block;
		max-width: 100%;
		margin: auto;
		height: auto;
	}
</style>
