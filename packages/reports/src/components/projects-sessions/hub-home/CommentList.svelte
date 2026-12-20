<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import type { Review } from '$reports/lib/projects-sessions/hub-home/prototypeReview.types';
	import MessageBox from './MessageBox.svelte';
	let {
		review,
		replying = $bindable(),
		draft = $bindable(),
		sending,
		send
	}: {
		review: Review;
		replying?: string;
		draft: string;
		sending: boolean;
		send: () => Promise<void>;
	} = $props();
</script>

<hx-div data-part="CommentList" data-harness-component="comment-list">
	{#each review.messages as message, index (message.id)}
		<hx-span class="number">{index + 1}</hx-span>
		<hx-strong>{message.authorName || 'Contributor'}</hx-strong><hx-p>{message.text}</hx-p>
		{#if review.comment}<hx-button
				type="button"
				disabled={sending}
				aria-pressed={replying === message.threadId}
				onclick={() => (replying = message.threadId)}>Reply</hx-button
			>{/if}
	{:else}<hx-p>No comments yet.</hx-p>{/each}
	{#if review.comment}
		{#if replying}<hx-button type="button" disabled={sending} onclick={() => (replying = undefined)}
				>Cancel reply</hx-button
			>{/if}

		<MessageBox
			bind:value={draft}
			{sending}
			{send}
			label="Comment on this part"
			placeholder="What should change?"
			action={replying ? 'Send reply' : 'Send comment'}
			maxlength={12000}
		/>
	{:else}<hx-p>This design is read-only.</hx-p>{/if}
</hx-div>

<style>
	.number {
		color: var(--oh-gold, #edc77a);
		font-variant-numeric: tabular-nums;
	}
	p {
		white-space: pre-wrap;
		margin: 6px 0 12px;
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
