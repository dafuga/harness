<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<!-- @harness-uid u_glwdf4lpg6 -->
<script lang="ts">
	import '../../../lib/styles/hub-home/personal-replies.css';
	import LinkifiedText from '../../shared-primitives/LinkifiedText.svelte';
	import DraftCard from './DraftCard.svelte';
	import type { HomeOutgoingDraft, HomeOutgoingVersion } from './hubHomeOutgoingDraft.types';
	import { openReplyChat, replyAreaLabels, replyChatLabel, replyHelperCopy } from './hubReplyTasks';
	import type { HubReplyScope, HubReplyTask } from './hubReplyTasks.types';

	/** The Reply task detail: the received message, the shared DraftCard, and history. */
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
	const editable = $derived(
		draft.status === 'draft' && (draft.delivery === 'idle' || draft.delivery === 'failed')
	);
	const finished = $derived(draft.status !== 'draft');
	const needsAttention = $derived(
		draft.delivery === 'failed' || draft.delivery === 'unconfirmed' || draft.canSend === false
	);
	const headerChip = $derived(finished ? 'Done' : needsAttention ? 'Your move' : 'Reply ready');
	const sentLabel = $derived(draft.status === 'discarded' ? 'Discarded' : 'Sent');
	let phase = $state<'open' | 'result' | 'leaving'>('open');
	let timers: ReturnType<typeof setTimeout>[] = [];

	$effect(() => () => timers.forEach(clearTimeout));

	/** Shows the result, then fades the panel out before closing it. */
	function finish(): void {
		phase = 'result';
		timers.push(setTimeout(() => (phase = 'leaving'), 700));
		timers.push(setTimeout(onClose, 1000));
	}

	async function handleSend(version: HomeOutgoingVersion): Promise<void> {
		await onSend(version);
		finish();
	}

	async function handleDiscard(version: HomeOutgoingVersion): Promise<void> {
		await onDiscard(version);
		finish();
	}
</script>

<hx-article
	class="reply-detail"
	aria-labelledby={titleId}
	data-status={draft.status}
	data-phase={phase}
>
	<hx-header class="reply-detail-head">
		<hx-span class="reply-chip" data-chip={finished ? 'done' : 'ready'}>{headerChip}</hx-span>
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

	<hx-section class="reply-send-wrap" aria-label="Your reply" data-scope={scope}>
		<hx-h4 class="reply-send-heading">Your reply</hx-h4>
		<DraftCard
			{draft}
			editedByUser={Boolean(task.editedByUser)}
			edit={editable ? (version, fields) => onEdit(version, fields.body) : undefined}
			send={handleSend}
			discard={handleDiscard}
		/>
		{#if editable}
			<hx-p class="reply-helper">Send uses exactly this text. {replyHelperCopy}</hx-p>
		{:else if finished}
			<hx-p class="reply-receipt">
				{sentLabel === 'Sent'
					? 'Sent exactly as shown. The item moved to Done.'
					: 'Discarded. The item moved to Done.'}
			</hx-p>
		{/if}
	</hx-section>

	<hx-section class="reply-history" aria-label="History">
		<hx-h4>History</hx-h4>
		<hx-ol>
			{#each task.history as entry (entry.at + entry.text)}
				<hx-li><hx-time>{entry.at}</hx-time> {entry.text}</hx-li>
			{/each}
		</hx-ol>
	</hx-section>
</hx-article>
