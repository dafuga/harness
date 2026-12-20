<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<!-- @harness-uid u_glwdf4lpg6 -->
<script lang="ts">
	import '../../../lib/styles/hub-home/personal-replies.css';
	import { tick } from 'svelte';
	import LinkifiedText from '../../shared-primitives/LinkifiedText.svelte';
	import { outgoingChannels, outgoingHref } from './hubHomeOutgoingDraft';
	import type { HomeOutgoingDraft, HomeOutgoingVersion } from './hubHomeOutgoingDraft.types';
	import { openReplyChat, replyAreaLabels, replyChatLabel, replyHelperCopy } from './hubReplyTasks';
	import type { HubReplyScope, HubReplyTask } from './hubReplyTasks.types';
	import { deriveSendCardState } from './hubSendCardState';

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
	let body = $state('');
	let uncertainKey = $state<string>();
	const channel = $derived(outgoingChannels[draft.message.channel]);
	const receipt = $derived(outgoingHref(draft.receipt?.url));
	const uncertainRevision = $derived(
		uncertainKey?.startsWith(`${draft.id}:`)
			? Number(uncertainKey.slice(draft.id.length + 1))
			: undefined
	);
	const card = $derived(
		deriveSendCardState(draft, {
			originalBody: draft.message.body,
			focused: false,
			uncertainRevision
		})
	);
	const finished = $derived(draft.status !== 'draft');
	const dirty = $derived(body !== draft.message.body);
	const sentLabel = $derived(draft.status === 'discarded' ? 'Discarded' : 'Sent');
	const needsAttention = $derived(
		card.phase === 'failed' || card.phase === 'unconfirmed' || draft.canSend === false
	);
	const headerChip = $derived(finished ? 'Done' : needsAttention ? 'Your move' : 'Reply ready');
	const cardChip = $derived(
		finished ? sentLabel : card.phase === 'failed' || !card.canEdit ? card.statusLabel : 'Editing'
	);
	let pending = $state<'send' | 'discard'>();
	let phase = $state<'open' | 'result' | 'leaving'>('open');
	let error = $state('');
	let timers: ReturnType<typeof setTimeout>[] = [];

	$effect(() => {
		body = draft.message.body;
	});
	$effect(() => () => timers.forEach(clearTimeout));

	/** Shows the result, then fades the panel out before closing it. */
	function finish() {
		phase = 'result';
		timers.push(setTimeout(() => (phase = 'leaving'), 700));
		timers.push(setTimeout(onClose, 1000));
	}

	function version(): HomeOutgoingVersion {
		return { id: draft.id, revision: draft.revision };
	}

	async function sendReply() {
		if (pending || !card.canSend) return;
		pending = 'send';
		error = '';
		try {
			if (dirty) {
				try {
					await onEdit(version(), body);
				} catch {
					error = 'Could not save your change. Nothing was sent.';
					return;
				}
				await tick();
				if (!card.canSend) return;
			}
			const target = version();
			try {
				await onSend(target);
				finish();
			} catch {
				uncertainKey = `${target.id}:${target.revision}`;
			}
		} finally {
			pending = undefined;
		}
	}

	async function discardReply() {
		if (pending || !card.canDiscard) return;
		pending = 'discard';
		error = '';
		try {
			await onDiscard(version());
			finish();
		} catch {
			error = 'Could not discard this reply. Check its latest status before trying again.';
		} finally {
			pending = undefined;
		}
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

	<hx-article class="reply-send-card" aria-label="Your reply">
		<hx-header class="reply-send-head">
			<hx-div>
				<hx-h4>Your reply</hx-h4>
				<hx-span class="reply-send-to"
					>{channel.label} to {draft.message.to.join(', ') || draft.message.account}</hx-span
				>
			</hx-div>
			<hx-span
				class="reply-chip"
				data-chip={card.canEdit ? 'editing' : finished ? 'done' : card.phase}>{cardChip}</hx-span
			>
		</hx-header>
		<hx-textarea
			class="reply-body"
			aria-label="Reply text"
			rows={5}
			bind:value={body}
			disabled={!card.canEdit}
		></hx-textarea>
		{#if finished}
			<hx-p class="reply-receipt">
				{sentLabel === 'Sent'
					? 'Sent exactly as shown. The item moved to Done.'
					: 'Discarded. The item moved to Done.'}
				{#if receipt}<hx-a href={receipt} target="_blank" rel="noopener noreferrer"
						>View receipt</hx-a
					>{/if}
				{#if task.editedByUser}<hx-span class="reply-edited">edited by you</hx-span>{/if}
			</hx-p>
		{:else}
			{#if card.canEdit}
				<hx-p class="reply-helper">Send uses exactly this text. {replyHelperCopy}</hx-p>
			{/if}
			<hx-footer class="reply-send-actions">
				{#if card.canEdit}
					<hx-button
						type="button"
						disabled={!dirty || Boolean(pending)}
						onclick={() => (body = draft.message.body)}>Undo changes</hx-button
					>
				{/if}
				<hx-button
					type="button"
					disabled={!card.canDiscard || Boolean(pending)}
					onclick={discardReply}>{pending === 'discard' ? 'Discarding' : 'Discard'}</hx-button
				>
				<hx-button
					type="button"
					class="reply-send"
					disabled={!card.canSend || Boolean(pending)}
					onclick={sendReply}>{pending === 'send' ? 'Sending…' : card.primaryLabel}</hx-button
				>
			</hx-footer>
			{#if card.notice}<hx-p class="reply-notice" role="status">{card.notice}</hx-p>{/if}
		{/if}
		{#if error}<hx-p class="reply-notice" role="alert">{error}</hx-p>{/if}
	</hx-article>

	<hx-section class="reply-history" aria-label="History">
		<hx-h4>History</hx-h4>
		<hx-ol>
			{#each task.history as entry (entry.at + entry.text)}
				<hx-li><hx-time>{entry.at}</hx-time> {entry.text}</hx-li>
			{/each}
		</hx-ol>
	</hx-section>
</hx-article>
