<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<!-- @harness-uid u_5rr43vn4s2 -->
<script lang="ts">
	import '../../../lib/styles/hub-home/personal-replies.css';
	import DraftCard from './DraftCard.svelte';
	import { draftScope } from './hubSendCardState';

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
</script>

<hx-article class="reply-card" aria-labelledby={titleId} data-column={placed.column}>
	<hx-div class="reply-card-top">
		<hx-span class="reply-chip" data-chip={chip}>{chip}</hx-span>
		{#if area}<hx-span class="reply-area">{area}</hx-span>{/if}
	</hx-div>
	<hx-h3 id={titleId} class="reply-card-title">{summary.title}</hx-h3>

	{#if task.id === draft.id}
		{#key draftScope(draft)}
			<DraftCard
				{draft}
				send={summary.showQuickSend ? send : undefined}
				preview={summary.preview}
				open={() => open(task)}
			/>
		{/key}
	{:else}<hx-p>Reply unavailable</hx-p>{/if}
</hx-article>
