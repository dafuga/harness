<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<!-- @harness-uid u_p9chatovly -->
<!-- @harness-uid u_anrq6zmbvs -->
<script lang="ts">
	import '$reports/lib/styles/hub-home/personal-workspace.css';
	import type { Snippet } from 'svelte';
	import '$reports/lib/styles/hub-home/modal-chat.css';
	import '$reports/lib/styles/hub-home/dock-chat.css';
	import '$reports/lib/styles/hub-home/chat-window.css';
	import MessageBubble from './MessageBubble.svelte';
	import EmptyMessage from './EmptyMessage.svelte';
	import MessageBox from './MessageBox.svelte';
	import SpeakButton from '../../shared-primitives/SpeakButton.svelte';
	import Select from '../../shared-primitives/Select.svelte';
	import { appendDictationText } from '../../../lib/projects-sessions/speechDictation';
	import type { HomeOutgoingActions, HomeOutgoingDraft } from './hubHomeOutgoingDraft.types';
	import DraftCard from './DraftCard.svelte';
	import ImageCard from './ImageCard.svelte';
	import { resolveChessPicture } from './hubChessImage';
	import type { PersonalChatMessage, PersonalWorkspaceChess } from './hubPersonalWorkspace.types';
	import type { PersonalAgentSummary } from './personalAgents.types';

	let {
		agent,
		agents = [],
		onSwitch,
		liveChat,
		canSend = true,
		drafts,
		chess = null,
		messages = [],
		onSendMessage,
		onOpenDetail,
		onClose,
		draftActions,
		part
	}: {
		agent: PersonalAgentSummary;
		agents?: PersonalAgentSummary[];
		onSwitch?: (id: string) => void;
		liveChat?: Snippet;
		canSend?: boolean;
		drafts: readonly HomeOutgoingDraft[];
		chess?: PersonalWorkspaceChess | null;
		messages?: readonly PersonalChatMessage[];
		onSendMessage: (agentId: string, text: string) => Promise<void>;
		onOpenDetail: (agentId: string) => void;
		onClose: () => void;
		draftActions: Pick<HomeOutgoingActions, 'send' | 'discard' | 'edit'>;
		part?: string;
	} = $props();

	const hidden = $derived(Math.max(0, messages.length - 8));
	class Composer {
		expanded = $state(false);
		input = $state('');
		failed = $state(false);
		sending = $state(false);
		dictationStatus = $state('');
	}

	const composers = new Map<string, Composer>();
	const composer = $derived.by(() => {
		const current = composers.get(agent.id);
		if (current) return current;
		const fresh = new Composer();
		composers.set(agent.id, fresh);
		return fresh;
	});

	const chessPicture = $derived(
		chess && chess.agentId === agent.id
			? resolveChessPicture({
					imageUrl: chess.imageUrl,
					fen: chess.fen,
					lastMove: chess.lastMove,
					alt: chess.alt,
					caption:
						chess.caption ??
						(chess.lastMove?.san ? `Position after ${chess.lastMove.san}` : undefined)
				})
			: undefined
	);

	const initials = $derived(
		agent.name
			.split(/\s+/)
			.slice(0, 2)
			.map((word) => word[0]?.toUpperCase() ?? '')
			.join('') || 'AG'
	);
	const subtitle = $derived(agent.followsLabel || agent.activity);

	async function submit(): Promise<void> {
		const draft = composer;
		draft.failed = false;
		const original = draft.input;
		const text = original.trim();
		if (!text || draft.sending) return;
		draft.sending = true;
		try {
			await onSendMessage(agent.id, text);
			if (draft.input === original) draft.input = '';
		} catch {
			draft.failed = true;
		} finally {
			draft.sending = false;
		}
	}
</script>

<hx-aside
	class="hp-chat-overlay"
	class:hh-home={Boolean(liveChat)}
	aria-label={`${agent.name} chat`}
	data-part={part}
	data-harness-component="personal-chat-overlay"
>
	<hx-header class="hp-chat-head">
		<hx-span class="hp-chat-avatar" aria-hidden="true">{initials}</hx-span>
		<hx-div class="hp-chat-who">
			{#if onSwitch && agents.length > 1}
				<Select
					label="Switch agent"
					disabled={composer.sending}
					value={agent.id}
					onchange={(event) => onSwitch?.(event.currentTarget.value)}
				>
					{#each agents as option (option.id)}<hx-option value={option.id}>{option.name}</hx-option
						>{/each}
				</Select>
			{:else}<hx-h2 class="hp-chat-name">{agent.name}</hx-h2>{/if}
			<hx-span class="hp-chat-sub">{subtitle}</hx-span>
		</hx-div>
		{#if !liveChat}<hx-button
				type="button"
				class="hp-chat-meta-btn"
				onclick={() => onOpenDetail(agent.id)}>Tools</hx-button
			>{/if}
		<hx-button
			type="button"
			class="hp-chat-close"
			aria-label={`Close ${agent.name} chat`}
			onclick={onClose}>×</hx-button
		>
	</hx-header>

	{#if liveChat}{@render liveChat()}{:else}<hx-div class="hp-chat-thread">
			{#if chess && chess.agentId === agent.id}
				<hx-div class="hp-chat-bubble" data-from="agent">
					<hx-p class="hp-chat-text">
						{agent.name}{#if chess.lastMove?.san}
							{' '}played <hx-strong>{chess.lastMove.san}</hx-strong> on iMessage.{/if} Current position:
					</hx-p>
					<ImageCard
						src={chessPicture?.src}
						alt={chessPicture?.alt}
						caption={chessPicture?.caption}
						unavailableMessage="Chess position unavailable."
						maxWidth="24rem"
					/>
				</hx-div>
			{/if}

			{#if hidden}
				<hx-button
					type="button"
					aria-expanded={composer.expanded}
					onclick={() => (composer.expanded = !composer.expanded)}
					>{composer.expanded
						? 'Hide earlier messages'
						: 'Show ' + hidden + ' earlier messages'}</hx-button
				>
			{/if}
			{#each messages.slice(composer.expanded ? 0 : hidden) as entry (entry.id)}
				<MessageBubble
					from={entry.from}
					text={entry.text}
					time={entry.at.slice(11, 16) || entry.at}
				/>
			{/each}
			{#each drafts as draft (draft.id)}
				<hx-div class="hp-chat-draft">
					<DraftCard
						{draft}
						send={draftActions.send}
						discard={draftActions.discard}
						edit={draftActions.edit}
					/>
				</hx-div>
			{/each}

			{#if !messages.length && !drafts.length && !(chess && chess.agentId === agent.id)}
				<EmptyMessage text="No messages yet." />
			{/if}
		</hx-div>

		{#if canSend}{#key agent.id}
				{@const local = composer}
				<MessageBox
					bind:value={local.input}
					sending={local.sending}
					send={submit}
					label={`Message ${agent.name}`}
					action="Send"
					chat
				>
					<SpeakButton
						disabled={local.sending}
						label={`Dictate to ${agent.name}`}
						onTranscript={(spoken) => (local.input = appendDictationText(local.input, spoken))}
						onStatus={(message) => (local.dictationStatus = message)}
					/>
				</MessageBox>
				{#if local.failed}<hx-p role="alert"
						>Message not confirmed. Check the conversation before trying again.</hx-p
					>{/if}
				{#if local.dictationStatus}<hx-p class="hp-chat-sub" role="status"
						>{local.dictationStatus}</hx-p
					>{/if}
			{/key}
		{:else}<EmptyMessage text="Personal chat is unavailable on this device." />{/if}
	{/if}
</hx-aside>
