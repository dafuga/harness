<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<!-- @harness-uid u_glwdf4lpg6 -->
<script lang="ts">
	import '../../../lib/styles/hub-home/personal-replies.css';

	import LinkifiedText from '../../shared-primitives/LinkifiedText.svelte';
	import DraftCard from './DraftCard.svelte';
	import { draftScope, hasDeliveryReceipt } from './hubSendCardState';

	import type { HomeOutgoingDraft, HomeOutgoingVersion } from './hubHomeOutgoingDraft.types';
	import { openReplyChat, replyAreaLabels, replyChatLabel, replyHelperCopy } from './hubReplyTasks';
	import type { HubReplyScope, HubReplyTask } from './hubReplyTasks.types';

	/** The Reply task detail: the received message, a Send card to edit in place, and history. */
	let {
		task,
		draft,
		scope,
		onEdit,
		onSend,
		onDiscard,
		onOpenChat,
		onClose
	}: {
		task: HubReplyTask;
		draft: HomeOutgoingDraft;
		scope: HubReplyScope;
		onEdit: (version: HomeOutgoingVersion, body: string) => Promise<void>;
		onSend: (version: HomeOutgoingVersion) => Promise<void>;
		onDiscard: (version: HomeOutgoingVersion) => Promise<void>;
		onOpenChat: (agentId: string) => void;
		onClose: () => void;
	} = $props();

	const titleId = $props.id();

	const finished = $derived(draft.status === 'discarded' || hasDeliveryReceipt(draft));
	let leaving = $state(false);
	let requested = $state<{ id: string; action: 'send' | 'discard' }>();
	$effect(() => {
		if (
			requested?.id !== draft.id ||
			!finished ||
			task.id !== draft.id ||
			draft.status !== (requested.action === 'send' ? 'sent' : 'discarded')
		)
			return;
		const fade = setTimeout(() => (leaving = true), 700);
		const close = setTimeout(onClose, 1000);
		return () => {
			clearTimeout(fade);
			clearTimeout(close);
			leaving = false;
		};
	});
</script>

<hx-article
	class="reply-detail"
	aria-labelledby={titleId}
	data-status={draft.status}
	data-phase={leaving ? 'leaving' : finished ? 'result' : 'open'}
>
	<hx-header class="reply-detail-head">
		<hx-span class="reply-chip" data-chip={finished ? 'done' : 'ready'}
			>{finished
				? 'Done'
				: draft.delivery === 'idle' && draft.status === 'draft'
					? 'Reply ready'
					: 'Reply'}</hx-span
		>
		<hx-span class="reply-area">{replyAreaLabels[task.area]}</hx-span>
		<hx-button type="button" class="reply-close" aria-label="Close" onclick={onClose}>×</hx-button>
	</hx-header>
	<hx-h3 id={titleId} class="reply-detail-title">{task.title}</hx-h3>

	<hx-blockquote class="reply-received">
		<hx-p><LinkifiedText text={task.received.text} /></hx-p>
		<hx-footer class="reply-received-meta">
			{task.received.from} wrote · {task.received.channel} · {task.received.at}
		</hx-footer>
	</hx-blockquote>
	<hx-button type="button" class="reply-chat" onclick={() => openReplyChat(task, onOpenChat)}
		>{replyChatLabel(task)}</hx-button
	>

	{#if task.id === draft.id}
		<hx-h4>Your reply</hx-h4>
		{#key draftScope(draft)}
			<DraftCard
				{draft}
				reply
				edit={(version, fields) => onEdit(version, fields.body)}
				send={(version) => {
					requested = { id: version.id, action: 'send' };
					return onSend(version);
				}}
				discard={(version) => {
					requested = { id: version.id, action: 'discard' };
					return onDiscard(version);
				}}
			/>
		{/key}
		{#if finished}
			<hx-p class="reply-receipt"
				>{draft.status === 'sent'
					? 'Sent exactly as shown. The item moved to Done.'
					: 'Discarded. The item moved to Done.'}
				{#if task.editedByUser}<hx-span class="reply-edited">edited by you</hx-span>{/if}</hx-p
			>
		{:else if draft.status === 'draft' && draft.delivery === 'idle'}<hx-p class="reply-helper"
				>Send uses exactly this text. {replyHelperCopy}</hx-p
			>{/if}
	{:else}<hx-p>Reply unavailable</hx-p>{/if}
	<hx-section class="reply-history" aria-label="History">
		<hx-h4>History</hx-h4>
		<hx-ol>
			{#each task.history as entry (entry.at + entry.text)}
				<hx-li><hx-time>{entry.at}</hx-time> {entry.text}</hx-li>
			{/each}
		</hx-ol>
	</hx-section>
</hx-article>
