<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<!-- @harness-uid u_5rr43vn4s2 -->
<script lang="ts">
	import '../../../lib/styles/hub-home/personal-replies.css';
	import LinkifiedText from '../../shared-primitives/LinkifiedText.svelte';
	import type { HomeOutgoingDraft, HomeOutgoingVersion } from './hubHomeOutgoingDraft.types';
	import { replyAreaTag, replyListSummary, replyTaskColumn } from './hubReplyTasks';
	import type { HubReplyScope, HubReplyTask } from './hubReplyTasks.types';

	/** A compact summary for Home and Board lists. It holds no inputs and never a composer. */
	let {
		task,
		draft,
		scope,
		open,
		send
	}: {
		task: HubReplyTask;
		draft: HomeOutgoingDraft;
		scope: HubReplyScope;
		open: (task: HubReplyTask) => void;
		send: (version: HomeOutgoingVersion) => void | Promise<void>;
	} = $props();

	const titleId = $props.id();
	const summary = $derived(replyListSummary(task, draft));
	const placed = $derived(replyTaskColumn(task, draft));
	const area = $derived(replyAreaTag(task, scope));
	const chip = $derived(placed.column === 'done' ? placed.label : summary.chip);
	let pending = $state(false);

	async function quickSend() {
		if (pending || !summary.showQuickSend) return;
		pending = true;
		try {
			await send({ id: draft.id, revision: draft.revision });
		} finally {
			pending = false;
		}
	}
</script>

<hx-article class="reply-card" aria-labelledby={titleId} data-column={placed.column}>
	<hx-div class="reply-card-top">
		<hx-span class="reply-chip" data-chip={chip}>{chip}</hx-span>
		{#if area}<hx-span class="reply-area">{area}</hx-span>{/if}
	</hx-div>
	<hx-h3 id={titleId} class="reply-card-title">{summary.title}</hx-h3>
	<hx-p class="reply-card-preview"><LinkifiedText text={summary.preview} /></hx-p>
	<hx-footer class="reply-card-actions">
		<hx-button type="button" class="reply-open" onclick={() => open(task)}>Open</hx-button>
		{#if summary.showQuickSend}
			<hx-button type="button" class="reply-send" disabled={pending} onclick={quickSend}
				>{pending ? 'Sending' : 'Send'}</hx-button
			>
		{/if}
	</hx-footer>
</hx-article>
