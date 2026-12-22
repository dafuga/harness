<!-- @harness-tier organism -->
<!-- @harness-atoms ../shared-primitives/atoms -->
<!-- @harness-uid u_gajnvwx5u6 -->
<script module lang="ts">
	export class ReviewScreenshot {
		name = $state('');
		status = $state('');
		processing = $state(false);
		data = $state<string>();
		failed = $state(false);
		get blocked() {
			return this.processing || this.failed;
		}
		private encode: (file: File) => Promise<string>;
		constructor(encode: (file: File) => Promise<string>) {
			this.encode = encode;
		}

		remove = () => {
			if (this.processing) return;
			this.data = undefined;
			this.name = '';
			this.failed = false;
			this.status = 'Screenshot removed';
		};

		async select(file: File) {
			if (this.processing) return;
			this.processing = true;
			this.status = 'Preparing screenshot…';
			try {
				this.data = await this.encode(file);
				this.name = file.name;
				this.failed = false;
				this.status = 'Screenshot attached';
			} catch {
				this.failed = true;
				this.status =
					'Could not attach this screenshot. Choose a PNG, JPEG or WebP image up to 20 MB or remove the selection.';
				if (!this.data) this.name = file.name;
				else this.status += ' The previous screenshot is still attached.';
			} finally {
				this.processing = false;
			}
		}
	}
</script>

<script lang="ts">
	import MessageBox from './hub-home/MessageBox.svelte';
	import Modal from '../shared-primitives/Modal.svelte';
	import type { DeliveryReviewActionsProps } from './DeliveryReviewActions.types';
	import { reviewScreenshotMax } from '../../../../../src/utils/projects-sessions/trackerDeliveryReview';

	let { busy, votes, feedback, onapprove, onsubmit }: DeliveryReviewActionsProps = $props();
	let asking = $state(false);
	let comment = $state('');
	const screenVotes = $derived(
		[...votes]
			.sort(([a], [b]) => a - b)
			.map(([screen, up]) => `${screen}${up ? '+' : '−'}`)
			.join(', ')
	);

	const screenshot = new ReviewScreenshot(screenshotData);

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
		if (!comment.trim() || busy || screenshot.blocked) return;
		const screens = screenVotes ? `\nScreen votes: ${screenVotes}` : '';
		asking = false;
		onsubmit(`Request changes\n${comment.trim()}${screens}`, screenshot.data);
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
			<MessageBox
				bind:value={comment}
				label="Comment"
				action="Send request"
				maxlength={1500}
				sending={busy}
				send={requestChanges}
				{screenshot}
			/>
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
