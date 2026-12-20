<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import type {
		Review,
		ReviewTarget
	} from '$reports/lib/projects-sessions/hub-home/prototypeReview.types';
	import MessageBox from './MessageBox.svelte';
	let {
		review,
		replying,
		target,
		pick,
		draft = $bindable(),
		sending,
		send
	}: {
		review: Review;
		replying?: string;
		target?: ReviewTarget;
		pick?: (next?: ReviewTarget, threadId?: string) => void;
		draft: string;
		sending: boolean;
		send: () => Promise<void>;
	} = $props();
</script>

<hx-div data-harness-component="comment-list">
	{#each review.messages as message, index (message.id)}
		<hx-span class="number">{index + 1}</hx-span>
		<hx-strong>{message.authorName || 'Contributor'}</hx-strong><hx-p>{message.text}</hx-p>
		{#if message.target && !review.comment}
			<hx-button
				type="button"
				disabled={sending}
				onclick={() => pick?.(message.target ?? undefined, message.threadId)}
				>Show {message.target.state} · {message.target.viewport}</hx-button
			>
		{/if}
		{#if review.comment}<hx-button
				type="button"
				disabled={sending}
				aria-pressed={replying === message.threadId}
				onclick={() => pick?.(message.target ?? undefined, message.threadId)}
				>{message.target
					? 'Reply · ' + message.target.state + ' · ' + message.target.viewport
					: 'Reply'}</hx-button
			>{/if}
	{:else}{#if !target}<hx-p>No comments yet.</hx-p>{/if}{/each}
	{#if target}<hx-p role="status"
			>Selected {target.state} · {target.viewport} · {Math.round(target.region.x * 100)}% from left, {Math.round(
				target.region.y * 100
			)}% from top</hx-p
		>{/if}
	{#if review.comment}
		{#if target && !replying}<hx-button type="button" disabled={sending} onclick={() => pick?.()}
				>Clear selection</hx-button
			>{/if}
		{#if replying}<hx-button type="button" disabled={sending} onclick={() => pick?.()}
				>Cancel reply</hx-button
			>{/if}

		<MessageBox
			bind:value={draft}
			{sending}
			{send}
			label={target ? 'Comment on selected region' : 'Comment on this part'}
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
