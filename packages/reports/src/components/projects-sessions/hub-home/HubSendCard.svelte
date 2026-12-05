<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<!-- @harness-uid u_z4gkt5a33b -->
<script lang="ts">
	import '../../../lib/styles/hub-home/personal-send-chess.css';
	import { untrack } from 'svelte';
	import HarnessIcon from '../../explorer-ui/HarnessIcon.svelte';
	import { outgoingChannels } from './hubHomeOutgoingDraft';
	import type { HomeOutgoingActions, HomeOutgoingDraft } from './hubHomeOutgoingDraft.types';
	import {
		commitSend,
		deriveSendCardState,
		initialSendCardLocal,
		undoChanges
	} from './hubSendCardState';
	import type { SendCardLocalState } from './hubSendCardState.types';

	let {
		draft,
		send,
		discard,
		edit
	}: {
		draft: HomeOutgoingDraft;
		send: HomeOutgoingActions['send'];
		discard: HomeOutgoingActions['discard'];
		edit?: HomeOutgoingActions['edit'];
	} = $props();

	const titleId = $props.id();
	// The first body seen is the agent's draft; Undo changes returns to it.
	let local = $state<SendCardLocalState>(untrack(() => initialSendCardLocal(draft)));
	const view = $derived(deriveSendCardState(draft, local));
	const channel = $derived(outgoingChannels[draft.message.channel]);
	const recipient = $derived(draft.message.to.join(', ') || draft.message.thread?.label || '');
	const canType = $derived(view.canEdit && edit !== undefined);
	let showOriginal = $state(false);
	let discarding = $state(false);
	let error = $state('');

	/** Grows the inline textbox with its text so the card shows all of it. */
	function growToFit(element: HTMLElement) {
		const resize = () => {
			element.style.height = 'auto';
			element.style.height = `${element.scrollHeight}px`;
		};
		element.addEventListener('input', resize);
		resize();
		return () => element.removeEventListener('input', resize);
	}

	async function sendNow() {
		error = '';
		const result = await commitSend(draft, local, { edit, send });
		if (result === 'not-saved') error = 'Could not save your change. Nothing was sent.';
	}

	async function undoNow() {
		if (!view.canUndo || !edit) return;
		error = '';
		try {
			await undoChanges(draft, local, edit);
		} catch {
			error = 'Could not undo this change. Try again.';
		}
	}

	async function discardNow() {
		if (!view.canDiscard || discarding) return;
		discarding = true;
		error = '';
		try {
			await discard({ id: draft.id, revision: draft.revision });
		} catch {
			error = 'Could not discard this draft. Check its latest status before trying again.';
		} finally {
			discarding = false;
		}
	}
</script>

<hx-article class="send-card" aria-labelledby={titleId} data-phase={view.phase}>
	<hx-header class="send-header">
		<hx-span class="send-icon"><HarnessIcon name={channel.icon} size={18} /></hx-span>
		<hx-div class="send-title">
			<hx-h3 id={titleId}>{channel.label} to {recipient}</hx-h3>
			<hx-span class="send-from">From {draft.message.account}</hx-span>
		</hx-div>
		<hx-span class="send-pill" role="status">{view.statusLabel}</hx-span>
	</hx-header>
	{#if draft.message.subject}
		<hx-p class="send-subject">Subject {draft.message.subject}</hx-p>
	{/if}
	{#if draft.message.thread?.label}
		<hx-p class="send-context">In reply to {draft.message.thread.label}</hx-p>
	{/if}
	{#if canType}
		<hx-textarea
			class="send-text"
			aria-label="Message text"
			rows={1}
			value={view.body}
			oninput={(event) => (local.text = event.currentTarget.value)}
			onfocus={() => (local.focused = true)}
			onblur={() => (local.focused = false)}
			{@attach growToFit}
		></hx-textarea>
	{:else}
		<hx-p class="send-text send-text-static">{view.body}</hx-p>
	{/if}
	{#if view.chipLabel}<hx-span class="send-chip">{view.chipLabel}</hx-span>{/if}
	{#if view.hint}<hx-p class="send-hint">{view.hint}</hx-p>{/if}
	{#if view.notice}<hx-p class="send-notice">{view.notice}</hx-p>{/if}
	{#if error}<hx-p class="send-notice" role="alert">{error}</hx-p>{/if}
	{#if view.hasChanges && view.phase !== 'editing'}
		<hx-div class="send-links">
			{#if view.canUndo}
				<hx-button class="send-link" type="button" onclick={undoNow}>Undo changes</hx-button>
			{/if}
			<hx-button
				class="send-link"
				type="button"
				aria-expanded={showOriginal}
				onclick={() => (showOriginal = !showOriginal)}>See the agent’s draft</hx-button
			>
		</hx-div>
		{#if showOriginal}
			<hx-p class="send-original" aria-label="The agent's draft">{view.originalBody}</hx-p>
		{/if}
	{/if}
	{#if view.receiptLabel}<hx-p class="send-receipt">{view.receiptLabel}</hx-p>{/if}
	{#if view.receiptHref}
		<hx-a class="send-link" href={view.receiptHref} target="_blank" rel="noopener noreferrer"
			>{draft.message.channel === 'gmail' ? 'Open in Gmail' : 'Open message'}</hx-a
		>
	{/if}
	{#if view.canDiscard || view.canSend || view.phase === 'sending'}
		<hx-footer class="send-actions">
			{#if view.canDiscard || view.phase === 'sending'}
				<hx-button
					type="button"
					class="po-action"
					disabled={!view.canDiscard || discarding}
					onclick={discardNow}>{discarding ? 'Discarding' : 'Discard'}</hx-button
				>
			{/if}
			{#if view.canSend || view.phase === 'sending'}
				<hx-button
					type="button"
					class="po-action send-primary"
					disabled={!view.canSend}
					onclick={sendNow}>{view.primaryLabel}</hx-button
				>
			{/if}
		</hx-footer>
	{/if}
</hx-article>
