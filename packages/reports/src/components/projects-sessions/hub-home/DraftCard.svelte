<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import '../../../lib/styles/hub-home/personal-send-chess.css';
	import { untrack } from 'svelte';
	import HarnessIcon from '../../explorer-ui/HarnessIcon.svelte';
	import LinkifiedText from '../../shared-primitives/LinkifiedText.svelte';
	import { outgoingChannels, outgoingHref } from './hubHomeOutgoingDraft';
	import type { HomeOutgoingActions, HomeOutgoingDraft } from './hubHomeOutgoingDraft.types';
	import { commitSend, deriveSendCardState, initialSendCardLocal } from './hubSendCardState';

	let {
		draft,
		send,
		discard,
		edit,
		openEditor,
		preview,
		open,
		reply = false
	}: {
		draft: HomeOutgoingDraft;
		send?: HomeOutgoingActions['send'];
		discard?: HomeOutgoingActions['discard'];
		edit?: HomeOutgoingActions['edit'];
		openEditor?: (draft: HomeOutgoingDraft, trigger: HTMLButtonElement) => void;
		preview?: string;
		open?: () => void;
		reply?: boolean;
	} = $props();
	const title = $props.id();
	const local = $state(untrack(() => initialSendCardLocal(draft)));
	const view = $derived(deriveSendCardState(draft, local));
	const message = $derived(draft.message);
	const channel = $derived(outgoingChannels[message.channel]);
	const recipient = $derived(message.to.join(', ') || message.thread?.label || '');
	const thread = $derived(outgoingHref(message.thread?.url));
	const dirty = $derived(view.body !== message.body);
	let editing = $state(false);
	let confirm = $state<'send' | 'discard'>();
	let feedback = $state('');
	let pending = $state(false);

	function undo() {
		local.text = undefined;
		editing = false;
		feedback = '';
	}
	async function copy() {
		const body = view.body;
		try {
			await navigator.clipboard.writeText(body);
			if (body === view.body) feedback = 'Copied';
		} catch {
			feedback = 'Could not copy. Select the message and copy it manually.';
		}
	}
	async function act() {
		if (pending) return;
		const action = confirm;
		confirm = undefined;
		pending = true;
		feedback = '';
		try {
			if (action === 'discard' && discard && view.canDiscard) {
				await discard({ id: draft.id, revision: draft.revision });
				feedback = 'Discard not confirmed. Check the draft and try again.';
			} else if ((action === 'send' || dirty) && send && view.canSend) {
				const result = await commitSend(draft, local, { edit, send });
				if (result === 'not-saved') {
					feedback = 'Could not save your change. Nothing was sent. Try again.';
					return;
				}
				if (result === 'saved') feedback = 'Save not confirmed. Check the draft and try again.';
				if (result === 'requested') local.uncertainRevision = draft.revision;
			}
		} catch {
			feedback = 'Could not discard this draft. Check its latest status before trying again.';
		} finally {
			pending = false;
		}
	}
</script>

<hx-article
	class="send-card"
	data-harness-component="draft-card"
	aria-labelledby={title}
	data-phase={view.phase}
>
	<hx-header class="send-header">
		<hx-span class="send-icon"><HarnessIcon name={channel.icon} size={18} /></hx-span>
		<hx-div class="send-title">
			<hx-h3 id={title} data-field="channel"
				>{channel.label} to {recipient || 'Recipient unavailable'}</hx-h3
			>
			<hx-span class="send-from">From {message.account}</hx-span>
		</hx-div>
		<hx-span class="send-pill" role="status" data-field="state">{view.statusLabel}</hx-span>
	</hx-header>
	{#if message.cc.length}<hx-span>Cc {message.cc.join(', ')}</hx-span>{/if}
	{#if message.subject}<hx-span>Subject {message.subject}</hx-span>{/if}
	{#if message.thread?.label}
		<hx-span
			>In reply to {#if thread}<hx-a href={thread} target="_blank" rel="noopener noreferrer"
					>{message.thread.label}</hx-a
				>{:else}{message.thread.label}{/if}</hx-span
		>
	{/if}
	{#if editing && edit && view.canEdit}
		<hx-textarea
			class="send-text"
			aria-label={reply ? 'Reply text' : 'Message text'}
			rows={4}
			disabled={pending}
			value={view.body}
			oninput={(e) => {
				local.text = e.currentTarget.value;
				feedback = '';
				confirm = undefined;
			}}
		></hx-textarea>
	{:else}
		<hx-div class="send-text" data-field="draft"
			><LinkifiedText text={preview ?? (view.body || 'Message unavailable')} /></hx-div
		>
	{/if}
	{#if view.notice}<hx-p class="send-notice">{view.notice}</hx-p>{/if}
	{#if view.receiptLabel}<hx-span class="send-receipt">{view.receiptLabel}</hx-span>{/if}
	{#if view.receiptHref}<hx-a href={view.receiptHref} target="_blank" rel="noopener noreferrer"
			>{message.channel === 'gmail' ? 'Open in Gmail' : 'View receipt'}</hx-a
		>{/if}
	{#if feedback}<hx-span role="status">{feedback}</hx-span>{/if}
	<hx-footer class="send-actions">
		{#if confirm}
			<hx-span>{confirm === 'send' ? 'Send to ' + recipient + '?' : 'Discard this draft?'}</hx-span>
			<hx-button type="button" onclick={() => (confirm = undefined)}>Cancel</hx-button>
			<hx-button type="button" class="send-primary" onclick={act}
				>{confirm === 'send' ? 'Confirm send' : 'Confirm discard'}</hx-button
			>
		{:else}
			{#if open}<hx-button type="button" onclick={open}>Open</hx-button>{/if}
			{#if view.canEdit && (edit || openEditor)}
				{#if editing}
					<hx-button type="button" disabled={pending} onclick={undo}>Undo changes</hx-button>
				{:else}
					<hx-button
						type="button"
						class="send-primary"
						disabled={pending}
						data-action="edit"
						onclick={(event) =>
							openEditor ? openEditor(draft, event.currentTarget) : (editing = true)}
						>Edit</hx-button
					>
				{/if}
			{/if}
			{#if view.body}<hx-button type="button" data-action="copy" onclick={copy}>Copy</hx-button
				>{/if}
			{#if send && (view.canSend || view.phase === 'sending')}
				<hx-button
					type="button"
					data-action="send"
					disabled={pending || !view.canSend || !recipient || !view.body.trim()}
					onclick={() => (dirty ? act() : (confirm = 'send'))}
					>{dirty ? 'Save changes' : view.primaryLabel}</hx-button
				>
			{/if}
			{#if discard && view.canDiscard}
				<hx-button
					type="button"
					data-action="discard"
					disabled={pending}
					onclick={() => (confirm = 'discard')}>Discard</hx-button
				>
			{/if}
		{/if}
	</hx-footer>
</hx-article>

<style>
	.send-card {
		container-type: inline-size;
	}
	.send-text {
		background: color-mix(in srgb, var(--hx-color-text) 5%, var(--hx-color-surface-raised));
		padding: var(--hx-space-12);
	}
	.send-actions {
		justify-content: flex-start;
	}
	.send-actions button {
		border-radius: var(--hx-radius-pill);
		border: var(--hx-border-thin) solid var(--hx-color-border-strong);
		font: inherit;
		padding: var(--hx-space-8) var(--hx-space-12);
		cursor: pointer;
	}
	.send-actions button:not(.send-primary) {
		background: var(--hx-color-surface-raised);
		color: inherit;
	}
	.send-actions button[data-action='discard'] {
		color: var(--hx-color-error);
		margin-left: auto;
	}
	.send-actions button:disabled {
		cursor: default;
		color: var(--hx-color-text-muted);
	}
	@container (max-width: 26rem) {
		.send-actions button {
			flex: 1 1 40%;
		}
	}
</style>
