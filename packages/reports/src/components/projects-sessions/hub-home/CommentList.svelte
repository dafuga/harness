<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import LinkifiedText from '$reports/components/shared-primitives/LinkifiedText.svelte';
	import type { Review, ReviewTarget } from '$reports/lib/projects-sessions/hub-home/prototypeReview.types';
	import MessageBox from './MessageBox.svelte';

	let {
		review,
		replying = $bindable(),
		target,
		pick,
		draft = $bindable(),
		sending,
		sendToSession = false,
		send,
		resolve,
		resolvedThreadIds = [],
		canResolve,onThread
	}: {
		review: Review | Pick<Review,'messages'|'comment'>;
 onThread?: (thread:string)=>void;
		replying?: string;
		target?: ReviewTarget;
		pick?: (next?: ReviewTarget, threadId?: string) => void;
		draft: string;
		sending: boolean;
		sendToSession?: boolean;
		send: () => Promise<void>;
		resolve?: (threadId: string) => Promise<void> | void;
		resolvedThreadIds?: readonly string[];
		canResolve?: boolean;
	} = $props();

	let resolvingId = $state<string>();
	let resolveError = $state<{ threadId: string; message: string }>();
	const threads = $derived(groupThreads(review.messages));
	const resolvedSet = $derived(new Set(resolvedThreadIds));
	const allowResolve = $derived(Boolean(review.comment && resolve && (canResolve ?? true)));
	const replyingIndex = $derived(replying ? threads.findIndex((t) => t.id === replying) : -1);
	const authorLabel = (name?: string | null) => {
		const label = name?.trim();
		// Raw account ids and email addresses are identifiers, never display names.
		if (!label || label.includes('@') || /^\d{10,}$/.test(label) || /^[0-9a-f]{32,}$/i.test(label))
			return 'Contributor';
		return label;
	};
	const replyBusy = $derived(sending || Boolean(resolvingId));
	const replyBanner = $derived(
		replyingIndex >= 0 ? `Replying to comment ${replyingIndex + 1}` : 'Replying to selected thread'
	);
	function groupThreads(messages: Review['messages']) {
		const byId = new Map<string, Review['messages']>();
		for (const m of messages) byId.set(m.threadId, [...(byId.get(m.threadId) ?? []), m]);
		return [...byId.entries()].map(([id, items]) => ({ id, messages: items }));
	}
	async function handleResolve(threadId: string) {
		if (!allowResolve || !resolve || replyBusy || resolvedSet.has(threadId)) return;
		resolvingId = threadId;
		resolveError = undefined;
		try {
			await resolve(threadId);
			if (replying === threadId && resolvedSet.has(threadId)) replying = undefined;
		} catch {
			resolveError = { threadId, message: 'Could not resolve this comment. Try again.' };
		} finally {
			resolvingId = undefined;
		}
	}
</script>

<hx-div class="comment-list" data-part="CommentList" data-harness-component="comment-list">
	{#each threads as thread, index (thread.id)}
		{@const root = thread.messages[0]}
		{@const replies = thread.messages.slice(1)}
		{@const isResolved = resolvedSet.has(thread.id)}
		<hx-article
			class="thread"
			class:is-replying={replying === thread.id}
			aria-label={`Comment ${index + 1}`}
			data-thread-id={thread.id}
			data-resolved={isResolved ? 'true' : undefined}
		>
			<hx-div class="row">
				<hx-span class="number">{index + 1}</hx-span>
				<hx-strong>{authorLabel(root.authorName)}</hx-strong>
				{#if replies.length}<hx-span class="meta"
						>{replies.length === 1 ? '1 reply' : `${replies.length} replies`}</hx-span
					>{/if}
				{#if isResolved}<hx-span class="badge" role="status">Resolved</hx-span>{/if}
			</hx-div>
			<hx-p><LinkifiedText text={root.text} /></hx-p>
			{#if replies.length}
				<hx-ol class="replies" aria-label={`Replies to comment ${index + 1}`}>
					{#each replies as reply (reply.id)}
						<hx-li>
							<hx-strong>{authorLabel(reply.authorName)}</hx-strong>
							<hx-p><LinkifiedText text={reply.text} /></hx-p>
						</hx-li>
					{/each}
				</hx-ol>
			{/if}
			{#if resolveError?.threadId === thread.id}<hx-p class="error" role="alert"
					>{resolveError.message}</hx-p
				>{/if}
			{#if root.target && !review.comment}
				<hx-button type="button" onclick={() => pick?.(root.target ?? undefined,thread.id)}>Show {root.target.state} · {root.target.viewport}</hx-button>
			{/if}
			{#if onThread && !isResolved}
 <hx-button type="button" disabled={sending||Boolean(draft.trim())} onclick={()=>onThread?.(thread.id)}>Reply</hx-button>
 {:else if review.comment && !isResolved}
				<hx-div class="row">
					<hx-button
						type="button"
						disabled={sending || resolvingId === thread.id}
						aria-pressed={replying === thread.id}
						onclick={() => pick ? pick(replying === thread.id ? undefined : root.target ?? undefined, replying === thread.id ? undefined : thread.id) : (replying = replying === thread.id ? undefined : thread.id)}
						>{root.target ? 'Reply · ' + root.target.state + ' · ' + root.target.viewport : 'Reply'}</hx-button
					>
					{#if allowResolve}<hx-button
							type="button"
							class="resolve"
							disabled={replyBusy}
							onclick={() => void handleResolve(thread.id)}
							>{resolvingId === thread.id ? 'Resolving…' : 'Resolve'}</hx-button
						>{/if}
				</hx-div>
			{/if}
		</hx-article>
	{:else}<hx-p class="meta">No comments yet.</hx-p>{/each}
	{#if review.comment}
		{#if replying}
			<hx-div class="row">
				<hx-span class="meta" role="status">{replyBanner}</hx-span>
				<hx-button type="button" disabled={replyBusy} onclick={() => pick ? pick() : (replying = undefined)}
					>Cancel reply</hx-button
				>
			</hx-div>
		{/if}
		{#if target}
			<hx-p>Selected {target.state} · {target.viewport} · {Math.round(target.region.x * 100)}% from left, {Math.round(target.region.y * 100)}% from top</hx-p>
			<hx-button type="button" disabled={sending} onclick={() => pick?.()}>Clear selection</hx-button>
		{/if}
		<MessageBox
			bind:value={draft}
			{sending}
			{send}
			label={target ? 'Comment on selected region' : 'Comment on this part'}
			placeholder="What should change?"
			action={replying ? 'Send reply' : sendToSession ? 'Send to session' : 'Send comment'}
			maxlength={12000}
		/>
	{:else if !onThread}<hx-p class="meta">This design is read-only.</hx-p>{/if}
</hx-div>

<style>
	.comment-list,
	.thread,
	.replies {
		display: grid;
		gap: var(--hx-space-8);
		min-width: 0;
	}
	.comment-list :global(a.hx-text-link) {
		color: var(--oh-info, var(--hx-color-info));
	}
	.thread {
		padding: var(--hx-space-12);
		border: var(--hx-border-thin) solid var(--oh-line, var(--hx-color-border));
		border-radius: var(--hx-radius-large);
		background: var(--oh-card, var(--hx-color-surface));
		overflow-wrap: anywhere;
	}
	.is-replying {
		border-color: var(--hx-color-primary-line);
	}
	.row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--hx-space-8);
	}
	.number {
		color: var(--hx-color-primary-ink);
		font-variant-numeric: var(--hx-style-numeric-tabular);
	}
	.meta {
		color: var(--oh-muted, var(--hx-color-text-muted));
		font-size: var(--hx-type-size-compact);
	}
	.error {
		color: var(--hx-color-error);
	}
	.badge {
		margin-inline-start: auto;
		padding: var(--hx-space-2) var(--hx-space-8);
		border: var(--hx-border-thin) solid var(--hx-color-success-line);
		border-radius: var(--hx-radius-pill);
		background: var(--hx-color-success-soft);
		color: var(--hx-color-success);
		font-size: var(--hx-type-size-xs);
	}
	p {
		white-space: pre-wrap;
		margin: 0;
	}
	.replies {
		list-style: none;
		margin: 0;
		padding-inline-start: var(--hx-space-12);
		border-inline-start: var(--hx-border-thick) solid var(--oh-line, var(--hx-color-border));
	}
	button {
		font: inherit;
		color: inherit;
		background: var(--oh-line, var(--hx-color-border));
		border: var(--hx-border-thin) solid transparent;
		border-radius: var(--hx-radius-pill);
		padding: var(--hx-space-10) var(--hx-space-16);
		min-height: 44px;
		cursor: pointer;
	}
	button[aria-pressed='true'] {
		background: var(--hx-color-primary-soft);
		border-color: var(--hx-color-primary-line);
		color: var(--hx-color-primary-ink);
	}
	button.resolve {
		background: transparent;
		border-color: var(--oh-line, var(--hx-color-border-strong));
	}
	button:focus-visible {
		outline: var(--hx-border-thick) solid var(--hx-color-primary);
		outline-offset: var(--hx-space-2);
	}
	button:disabled {
		opacity: var(--hx-opacity-disabled);
	}
</style>
