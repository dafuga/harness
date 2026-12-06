<!-- @harness-tier organism -->
<!-- @harness-atoms ../shared-primitives/atoms -->
<!-- @harness-uid u_gajnvwx5u6 -->
<script lang="ts">
	import Modal from '../Modal.svelte';
	import type { DeliveryReviewActionsProps } from './DeliveryReviewActions.types';
	import { reviewScreenshotMax } from '../../../../../src/utils/projects-sessions/trackerDeliveryReview';

	let { busy, votes, feedback, onapprove, onsubmit }: DeliveryReviewActionsProps = $props();
	let asking = $state(false);
	let comment = $state('');
	let photo = $state<string>();
	let photoStatus = $state('');
	let processing = $state(false);
	const screenVotes = $derived(
		[...votes]
			.sort(([a], [b]) => a - b)
			.map(([screen, up]) => `${screen}${up ? '+' : '−'}`)
			.join(', ')
	);

	async function photoSelected(event: Event) {
		const file = (event.currentTarget as HTMLInputElement).files?.[0];
		photo = undefined;
		photoStatus = '';
		if (!file || processing) return;
		processing = true;
		try {
			photo = await screenshotData(file);
			photoStatus = 'Screenshot attached';
		} catch {
			photoStatus = 'Could not attach this screenshot. Choose a PNG, JPEG or WebP image.';
		} finally {
			processing = false;
		}
	}

	async function screenshotData(file: File) {
		if (!/^image\/(?:jpeg|png|webp)$/.test(file.type) || file.size > 20 * 1024 * 1024)
			throw new TypeError('Unsupported screenshot');
		const bitmap = await createImageBitmap(file);
		try {
			const canvas = document.createElement('canvas');
			const context = canvas.getContext('2d', { alpha: false });
			if (!context) throw new Error('Screenshot canvas unavailable');
			const longest = Math.max(bitmap.width, bitmap.height);
			for (const size of [1200, 900, 600, 400]) {
				const scale = Math.min(1, size / longest);
				canvas.width = Math.max(1, Math.round(bitmap.width * scale));
				canvas.height = Math.max(1, Math.round(bitmap.height * scale));
				context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
				const data = canvas.toDataURL('image/jpeg', 0.76);
				if (data.length <= reviewScreenshotMax) return data;
			}
			throw new Error('Screenshot too large');
		} finally {
			bitmap.close();
		}
	}

	function requestChanges() {
		if (!comment.trim() || busy || processing) return;
		const screens = screenVotes ? `\nScreen votes: ${screenVotes}` : '';
		asking = false;
		onsubmit(`Request changes\n${comment.trim()}${screens}`, photo);
	}
</script>

<hx-section
	class="delivery-actions"
	aria-label="Review decision"
	data-harness-component="projects-sessions-delivery-review-actions"
>
	<hx-button type="button" class="delivery-approve" disabled={busy} onclick={onapprove}
		>Approve</hx-button
	>
	<hx-button type="button" disabled={busy} onclick={() => (asking = true)}
		>Request changes</hx-button
	>
	{#if screenVotes}
		<hx-button
			type="button"
			disabled={busy}
			onclick={() => onsubmit(`Screen votes: ${screenVotes}`)}>Submit screen votes</hx-button
		>
	{/if}
	{#if feedback}<hx-p role="status">{feedback}</hx-p>{/if}
</hx-section>

{#if asking}
	<Modal isOpen title="Request changes" variant="text" onClose={() => (asking = false)}>
		<hx-div class="delivery-feedback">
			<hx-label for="delivery-comment">Comment</hx-label>
			<hx-textarea id="delivery-comment" rows="5" maxlength={1500} bind:value={comment}
			></hx-textarea>
			<hx-label for="delivery-screenshot">Marked-up screenshot (optional)</hx-label>
			<hx-input-file
				id="delivery-screenshot"
				accept="image/png,image/jpeg,image/webp"
				disabled={processing}
				onchange={photoSelected}
			/>
			{#if photoStatus}<hx-p role="status">{photoStatus}</hx-p>{/if}
			<hx-button
				type="button"
				class="delivery-approve"
				disabled={busy || processing || !comment.trim()}
				onclick={requestChanges}>Send request</hx-button
			>
		</hx-div>
	</Modal>
{/if}

<style>
	.delivery-actions,
	.delivery-feedback {
		display: grid;
		gap: var(--hx-space-8);
	}
	.delivery-feedback {
		padding: var(--hx-space-16);
	}
	textarea {
		box-sizing: border-box;
		width: 100%;
		resize: vertical;
		background: var(--hx-color-background);
		color: var(--hx-color-text);
		font: inherit;
		font-size: var(--hx-type-size-base);
	}
	button {
		min-height: var(--hx-space-44);
		padding: var(--hx-space-8) var(--hx-space-12);
		border: var(--hx-border-thin) solid var(--hx-color-border-strong);
		border-radius: var(--hx-radius-small);
		background: var(--hx-color-surface);
		color: var(--hx-color-text);
		font: inherit;
	}
	button.delivery-approve {
		background: var(--hx-color-primary);
		color: var(--hx-color-primary-contrast);
	}
	button:disabled {
		opacity: var(--hx-opacity-disabled);
	}
</style>
