<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<!-- @harness-uid u_p9chatovly -->
<!-- @harness-uid u_anrq6zmbvs -->
<script lang="ts">
	import '$reports/lib/styles/hub-home/personal-workspace.css';
	import SpeechMicButton from '../../shared-primitives/SpeechMicButton.svelte';
	import { appendDictationText } from '../../../lib/projects-sessions/speechDictation';
	import type { HomeOutgoingActions, HomeOutgoingDraft } from './hubHomeOutgoingDraft.types';
	import HubChessBoard from './HubChessBoard.svelte';
	import HubSendCard from './HubSendCard.svelte';
	import type { PersonalChatMessage, PersonalWorkspaceChess } from './hubPersonalWorkspace.types';
	import type { PersonalAgentSummary } from './personalAgents.types';

	let {
		agent,
		drafts,
		chess = null,
		messages = [],
		onSendMessage,
		onOpenDetail,
		onClose,
		draftActions
	}: {
		agent: PersonalAgentSummary;
		drafts: readonly HomeOutgoingDraft[];
		chess?: PersonalWorkspaceChess | null;
		messages?: readonly PersonalChatMessage[];
		onSendMessage: (agentId: string, text: string) => Promise<void>;
		onOpenDetail: (agentId: string) => void;
		onClose: () => void;
		draftActions: Pick<HomeOutgoingActions, 'send' | 'discard' | 'edit'>;
	} = $props();

	let input = $state('');
	let sending = $state(false);
	let dictationStatus = $state('');
	const initials = $derived(
		agent.name
			.split(/\s+/)
			.slice(0, 2)
			.map((word) => word[0]?.toUpperCase() ?? '')
			.join('') || 'AG'
	);
	const subtitle = $derived(agent.followsLabel || agent.activity);

	async function submit(event: SubmitEvent): Promise<void> {
		event.preventDefault();
		const text = input.trim();
		if (!text || sending) return;
		sending = true;
		try {
			await onSendMessage(agent.id, text);
			input = '';
		} finally {
			sending = false;
		}
	}
</script>

<hx-aside
	class="hp-chat-overlay"
	aria-label={`${agent.name} chat`}
	data-harness-component="personal-chat-overlay"
>
	<hx-header class="hp-chat-head">
		<hx-span class="hp-chat-avatar" aria-hidden="true">{initials}</hx-span>
		<hx-div class="hp-chat-who">
			<hx-h2 class="hp-chat-name">{agent.name}</hx-h2>
			<hx-span class="hp-chat-sub">{subtitle}</hx-span>
		</hx-div>
		<hx-button type="button" class="hp-chat-meta-btn" onclick={() => onOpenDetail(agent.id)}
			>Tools</hx-button
		>
		<hx-button
			type="button"
			class="hp-chat-close"
			aria-label={`Close ${agent.name} chat`}
			onclick={onClose}>×</hx-button
		>
	</hx-header>

	<hx-div class="hp-chat-thread">
		{#if chess && chess.agentId === agent.id}
			<hx-div class="hp-chat-bubble" data-from="agent">
				<hx-p class="hp-chat-text">
					{agent.name} played <hx-strong>{chess.lastMove.san}</hx-strong> on iMessage. Your move.
				</hx-p>
				<HubChessBoard
					fen={chess.fen}
					lastMove={chess.lastMove}
					caption={`Board after ${chess.lastMove.san}`}
				/>
			</hx-div>
		{/if}

		{#each messages as entry (entry.id)}
			<hx-div class="hp-chat-bubble" data-from={entry.from}>
				<hx-p class="hp-chat-text">{entry.text}</hx-p>
				<hx-span class="hp-chat-time">{entry.at.slice(11, 16) || entry.at}</hx-span>
			</hx-div>
		{/each}

		{#each drafts as draft (draft.id)}
			<hx-div class="hp-chat-draft">
				<HubSendCard
					{draft}
					send={draftActions.send}
					discard={draftActions.discard}
					edit={draftActions.edit}
				/>
			</hx-div>
		{/each}

		{#if !messages.length && !drafts.length && !(chess && chess.agentId === agent.id)}
			<hx-p class="hp-chat-empty">No messages yet. Write below to talk with {agent.name}.</hx-p>
		{/if}
	</hx-div>

	<hx-form class="hp-chat-compose" onsubmit={submit}>
		<hx-input
			type="text"
			class="hp-chat-input"
			placeholder={`Message ${agent.name}`}
			aria-label={`Message ${agent.name}`}
			bind:value={input}
		/>
		<SpeechMicButton
			disabled={sending}
			label={`Dictate to ${agent.name}`}
			onTranscript={(spoken) => (input = appendDictationText(input, spoken))}
			onStatus={(message) => (dictationStatus = message)}
		/>
		<hx-button type="submit" class="hp-chat-send" disabled={!input.trim() || sending}>
			{sending ? 'Sending' : 'Send'}
		</hx-button>
	</hx-form>
	{#if dictationStatus}<hx-p class="hp-chat-sub" role="status">{dictationStatus}</hx-p>{/if}
</hx-aside>
