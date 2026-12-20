<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import CommentList from './CommentList.svelte';
	import { onMount } from 'svelte';
	import Modal from '$reports/components/Modal.svelte';
	import type {
		Review,
		ReviewReader,
		ReviewTarget,
		Selection
	} from '$reports/lib/projects-sessions/hub-home/prototypeReview.types';
	import PrototypeCanvas from './PrototypeCanvas.svelte';
	import '$reports/lib/styles/hub-home/opus-home.css';
	let { selection, read, close }: { selection: Selection; read: ReviewReader; close: () => void } =
		$props();
	let review = $state.raw<Review>();
	let replying = $state<string>();
	let target = $state<ReviewTarget>();
	let index = $state(0);
	function change(next: number) {
		if (next === index) return;
		index = next;
		target = undefined;
		replying = undefined;
	}
	function pick(next?: ReviewTarget, threadId?: string) {
		if (sending) return;
		if (next && review) {
			const found = review.images.findIndex(
				(image) =>
					image.sha256 === next.imageSha256 &&
					image.state === next.state &&
					image.viewport === next.viewport
			);
			if (found < 0) return;
			index = found;
		}
		replying = threadId;
		target = next;
		comments = true;
		notice = '';
	}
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
			if (!review.images[index]) index = 0;
		} catch {
			error = true;
		}
	}
	onMount(() => {
		void refresh();
	});
	async function send() {
		const post = review?.comment;
		const text = draft.trim();
		if (!post || !text || sending) return;
		sending = true;
		try {
			const state = await post(text, crypto.randomUUID(), replying, replying ? undefined : target);
			target = undefined;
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

<Modal
	isOpen
	title={selection.part}
	summary={selection.version}
	variant="section"
	clampTitle
	onClose={close}
>
	{#snippet actions()}{#if review}<hx-button
				class="toggle"
				type="button"
				aria-expanded={comments}
				onclick={() => (comments = !comments)}>Comments ({review.messages.length})</hx-button
			>
		{/if}{/snippet}
	<hx-section class="oh-page" data-harness-component="prototype-page">
		{#if notice}<hx-p role="status">{notice}</hx-p>{/if}
		{#if error}
			<hx-p role="alert">Reload this design to check its current version.</hx-p>
			<hx-button type="button" onclick={refresh}>Reload</hx-button>
		{:else if review}
			<hx-div class="layout" class:comments>
				<PrototypeCanvas
					{review}
					{index}
					{target}
					{pick}
					{change}
					{sending}
					title={selection.part}
				/>
				{#if comments}
					<hx-section class="oh-group" aria-label="Comments">
						{#if review.consumers.length}<hx-p>Used by {review.consumers.join(', ')}</hx-p>{/if}
						<CommentList {review} {replying} {target} {pick} bind:draft {sending} {send} />
					</hx-section>
				{/if}
			</hx-div>
		{:else}<hx-p role="status">Loading design…</hx-p>{/if}
	</hx-section>
</Modal>

<style>
	:global(dialog.viewer-dialog[open]:has([data-harness-component='prototype-page'])) {
		display: flex;
		flex-direction: column;
		box-sizing: border-box;
		width: 100vw;
		max-width: none;
		height: 100dvh;
		max-height: none;
		margin: 0;
		border: 0;
		border-radius: 0;
		padding: 0;
		background: #191919;
		color: #f5f4f1;
	}
	:global(dialog:has([data-harness-component='prototype-page']) .viewer-header) {
		padding: calc(env(safe-area-inset-top) + 8px) 14px 8px;
		display: flex;
		gap: 10px;
		align-items: center;
		background: #212121;
		border-bottom: 1px solid #31312e;
	}
	:global(dialog:has([data-harness-component='prototype-page']) .hh-dialog-titles) {
		min-width: 0;
		flex: 1;
	}
	:global(dialog:has([data-harness-component='prototype-page']) .viewer-header p) {
		margin: 0;
		color: #a3a19a;
		font-size: 13px;
	}
	:global(dialog:has([data-harness-component='prototype-page']) .viewer-header button) {
		background: #31312e;
		color: inherit;
		border: 0;
		border-radius: 24px;
		min-height: 44px;
		cursor: pointer;
	}
	:global(dialog:has([data-harness-component='prototype-page']) .viewer-content) {
		padding: 10px;
		overflow: auto;
		min-height: 0;
		flex: 1;
	}
	.toggle {
		width: auto;
		padding: 0 14px;
		align-self: center;
		font-size: 13px;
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
	button {
		font: inherit;
		color: inherit;
		background: var(--oh-line);
		border: 0;
		border-radius: 20px;
		padding: 10px 16px;
		min-height: 44px;
	}
	button {
		cursor: pointer;
		justify-self: start;
		align-self: start;
	}
	button:disabled {
		opacity: 0.6;
	}
</style>
