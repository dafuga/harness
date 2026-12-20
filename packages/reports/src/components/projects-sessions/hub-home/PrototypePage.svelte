<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import CommentList from './CommentList.svelte';
	import { MediaQuery } from 'svelte/reactivity';
	import { onMount } from 'svelte';
	import DetailPanel from './DetailPanel.svelte';
	import HarnessIcon from '../../explorer-ui/HarnessIcon.svelte';
	import type {
		Review,
		ReviewReader,
		Selection
	} from '$reports/lib/projects-sessions/hub-home/prototypeReview.types';
	import PrototypeCanvas from './PrototypeCanvas.svelte';
	import '$reports/lib/styles/hub-home/opus-home.css';
	let { selection, read, close }: { selection: Selection; read: ReviewReader; close: () => void } =
		$props();
	let review = $state.raw<Review>();
	let chosen = $state<string>();
	function imageKey({ viewport, state, option, sha256 }: Review['images'][number]) {
		return JSON.stringify([viewport, state, option, sha256]);
	}
	const phone = new MediaQuery('(max-width: 719px)');
	const tablet = new MediaQuery('(min-width: 720px) and (max-width: 960px)');
	const images = $derived(review?.images ?? []);
	const sharedVersion = $derived(images.every((image) => image.state === selection.version));
	const selected = $derived.by(() => {
		const match = images.find((image) => imageKey(image) === chosen);
		const viewport = phone.current ? 'phone' : tablet.current ? 'tablet' : undefined;
		return match ?? images.find((image) => image.viewport === viewport) ?? images[0];
	});
	let replying = $state<string>();
	let draft = $state('');
	let sending = $state(false);
	let notice = $state('');
	let error = $state(false);
	let comments = $state(false);
	async function refresh() {
		error = false;
		review = undefined;
		try {
			review = await read(selection);
		} catch {
			error = true;
		}
	}
	let dialog: HTMLDialogElement;
	onMount(() => {
		dialog.showModal();
		void refresh();
	});
	async function send() {
		const post = review?.comment;
		const text = draft.trim();
		if (!post || !text || sending) return;
		sending = true;
		try {
			const state = await post(text, crypto.randomUUID(), replying);
			draft = '';
			replying = undefined;
			notice = state === 'shared' ? 'Comment shared.' : 'Saved on this device. Waiting to share.';
			await refresh();
			if (error) notice += ' Reload to see the latest discussion.';
		} catch {
			notice = 'Comment not confirmed. Check the latest comments before sending again.';
			review = undefined;
			error = true;
		} finally {
			sending = false;
		}
	}
</script>

<hx-dialog class="prototype" bind:this={dialog} aria-label={selection.part} onclose={close}>
	<DetailPanel
		kind="part"
		title={selection.part}
		subtitle={selection.version}
		onBack={() => dialog.close()}
	>
		{#snippet actions()}
			{#if images.length > 1}
				<hx-span class="toggle sizes">
					<HarnessIcon name="platforms" size={20} />
					<hx-select
						aria-label="Screen size"
						title="Screen size"
						value={imageKey(selected)}
						onchange={(event) => (chosen = event.currentTarget.value)}
					>
						{#each images as image}
							<hx-option value={imageKey(image)}
								>{sharedVersion ? image.viewport : image.state + ' · ' + image.viewport}</hx-option
							>
						{/each}
					</hx-select>
				</hx-span>
			{/if}
			{#if review}
				<hx-button
					class="toggle"
					type="button"
					aria-label={`Comments, ${review.messages.length} open`}
					aria-expanded={comments}
					onclick={() => (comments = !comments)}
				>
					<HarnessIcon name="message" size={20} />
					{review.messages.length}
				</hx-button>
			{/if}
		{/snippet}
		<hx-section class="oh-page" data-harness-component="prototype-page">
			{#if notice}<hx-p role="status">{notice}</hx-p>{/if}
			{#if error}
				<hx-p role="alert">Reload this design to check its current version.</hx-p>
				<hx-button class="toggle" type="button" onclick={refresh}>Reload</hx-button>
			{:else if review}
				<hx-div class="layout" class:comments>
					<PrototypeCanvas
						review={selected ? { ...review, images: [selected] } : review}
						title={selection.part}
					/>
					{#if comments}
						<hx-section class="oh-group" aria-label="Comments">
							{#if review.consumers.length}<hx-p>Used by {review.consumers.join(', ')}</hx-p>{/if}
							<CommentList {review} bind:replying bind:draft {sending} {send} />
						</hx-section>
					{/if}
				</hx-div>
			{:else}<hx-p role="status">Loading design…</hx-p>{/if}
		</hx-section>
	</DetailPanel>
</hx-dialog>

<style>
	.prototype {
		--hx-color-surface: #191919;
		--hx-color-text: #f5f4f1;
		--hx-color-text-muted: #a3a19a;
		--hx-color-border: #31312e;
		box-sizing: border-box;
		width: 100vw;
		max-width: none;
		height: 100dvh;
		max-height: none;
		margin: 0;
		border: 0;
		padding: 0;
		background: var(--hx-color-surface);
	}
	.prototype :global(.hx-detail-panel) {
		width: 100%;
		border: 0;
	}
	.prototype :global(.hx-detail-panel-head) {
		padding: calc(env(safe-area-inset-top) + 8px) 14px 8px;
		background: #212121;
	}
	.prototype :global(.hx-detail-panel-title) {
		display: -webkit-box;
		-webkit-box-orient: vertical;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		overflow: hidden;
	}
	.prototype :global(.hx-detail-panel-body) {
		padding: 10px;
	}
	.prototype :global(.hx-detail-panel-icon),
	.toggle {
		background: var(--hx-color-border);
		border: 0;
		border-radius: 24px;
		min-height: 44px;
	}
	.toggle {
		display: inline-flex;
		align-self: start;
		cursor: pointer;
		align-items: center;
		gap: var(--hx-space-8);
		padding: 0 14px;
		font-size: 13px;
		color: var(--hx-color-text);
	}
	.sizes {
		position: relative;
		justify-content: center;
		width: var(--hx-space-44);
		padding: 0;
	}
	.sizes select {
		position: absolute;
		inset: 0;
		width: 100%;
		opacity: 0;
		cursor: pointer;
	}
	.sizes:focus-within,
	.toggle[aria-expanded='true'] {
		outline: var(--hx-border-thin) solid currentColor;
	}

	.layout {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: 16px;
		overflow-wrap: anywhere;
	}
	@media (min-width: 850px) {
		.comments {
			grid-template-columns: minmax(0, 1fr) minmax(240px, 31%);
		}
	}
	@media (max-width: 849px) {
		.comments section {
			grid-row: 1;
		}
	}
</style>
