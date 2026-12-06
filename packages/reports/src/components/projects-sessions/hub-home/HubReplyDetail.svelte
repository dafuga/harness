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
	const channel = $derived(outgoingChannels[draft.message.channel]);
	const receipt = $derived(outgoingHref(draft.receipt?.url));
	const editable = $derived(draft.status === 'draft' && draft.delivery !== 'sending');
	const finished = $derived(draft.status !== 'draft');
	const dirty = $derived(body !== draft.message.body);
	const sentLabel = $derived(draft.status === 'discarded' ? 'Discarded' : 'Sent');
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

	async function act(action: 'send' | 'discard') {
		if (pending || !editable) return;
		const version = () => ({ id: draft.id, revision: draft.revision });
		pending = action;
		error = '';
		try {
			if (action === 'send' && dirty) {
				await onEdit(version(), body);
				await tick();
			}
			await (action === 'send' ? onSend : onDiscard)(version());
			finish();
		} catch {
			error =
				action === 'send'
					? 'Could not send this reply. Check its latest status before trying again.'
					: 'Could not discard this reply. Check its latest status before trying again.';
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
		<hx-span class="reply-chip" data-chip={finished ? 'done' : 'ready'}
			>{finished ? 'Done' : 'Reply ready'}</hx-span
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

	<hx-article class="reply-send-card" aria-label="Your reply">
		<hx-header class="reply-send-head">
			<hx-div>
				<hx-h4>Your reply</hx-h4>
				<hx-span class="reply-send-to"
					>{channel.label} to {draft.message.to.join(', ') || draft.message.account}</hx-span
				>
			</hx-div>
			<hx-span class="reply-chip" data-chip={editable ? 'editing' : 'done'}
				>{editable ? 'Editing' : sentLabel}</hx-span
			>
		</hx-header>
		<hx-textarea
			class="reply-body"
			aria-label="Reply text"
			rows={5}
			bind:value={body}
			disabled={!editable}
		></hx-textarea>
		{#if editable}
			<hx-p class="reply-helper">Send uses exactly this text. {replyHelperCopy}</hx-p>
			<hx-footer class="reply-send-actions">
				<hx-button
					type="button"
					disabled={!dirty || Boolean(pending)}
					onclick={() => (body = draft.message.body)}>Undo changes</hx-button
				>
				<hx-button type="button" disabled={Boolean(pending)} onclick={() => act('discard')}
					>{pending === 'discard' ? 'Discarding' : 'Discard'}</hx-button
				>
				<hx-button
					type="button"
					class="reply-send"
					disabled={Boolean(pending)}
					onclick={() => act('send')}>{pending === 'send' ? 'Sending' : 'Send'}</hx-button
				>
			</hx-footer>
		{:else}
			<hx-p class="reply-receipt">
				{sentLabel === 'Sent'
					? 'Sent exactly as shown. The item moved to Done.'
					: 'Discarded. The item moved to Done.'}
				{#if receipt}<hx-a href={receipt} target="_blank" rel="noopener noreferrer"
						>View receipt</hx-a
					>{/if}
				{#if task.editedByUser}<hx-span class="reply-edited">edited by you</hx-span>{/if}
			</hx-p>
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
