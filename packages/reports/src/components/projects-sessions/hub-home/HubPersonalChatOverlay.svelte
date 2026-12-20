<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<!-- @harness-uid u_p9chatovly -->
<!-- @harness-uid u_anrq6zmbvs -->
<script lang="ts">
	import '$reports/lib/styles/hub-home/personal-workspace.css';
	import MessageBox from './MessageBox.svelte';
	import SpeechMicButton from '../../shared-primitives/SpeechMicButton.svelte';
	import { appendDictationText } from '../../../lib/projects-sessions/speechDictation';
	import type { HomeOutgoingActions, HomeOutgoingDraft } from './hubHomeOutgoingDraft.types';
	import ChessBoard from './ChessBoard.svelte';
	import { validateChessMove } from './ChessBoard';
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

	class Composer {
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
	const moves = $derived.by(() => {
		if (!chess || chess.agentId !== agent.id || !Array.isArray(chess.legalMoves)) return [];
		const { fen, legalMoves } = chess;
		return [
			...new Set(
				legalMoves.filter((san) => typeof san === 'string' && validateChessMove(fen, san).legal)
			)
		];
	});

	function pick(san: string) {
		if (composer.sending || !moves.includes(san)) return;
		const text = composer.input;
		composer.input = text && !/\s$/.test(text) ? text + ' ' + san : text + san;
	}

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
		const text = draft.input.trim();
		if (!text || draft.sending) return;
		draft.sending = true;
		try {
			await onSendMessage(agent.id, text);
			draft.input = '';
		} catch {
			draft.failed = true;
		} finally {
			draft.sending = false;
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
				{#if moves.length && !composer.sending}
					{#key agent.id}
						<ChessBoard
							fen={chess.fen}
							lastMove={chess.lastMove}
							caption="Pick a move to add it to your draft."
							suggestedMoves={moves}
							onMovePicked={(move) => pick(move.san)}
						/>
					{/key}
				{:else}
					<HubChessBoard
						fen={chess.fen}
						lastMove={chess.lastMove}
						caption={`Board after ${chess.lastMove.san}`}
					/>
				{/if}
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

	{#key agent.id}
		{@const local = composer}
		<MessageBox
			bind:value={local.input}
			sending={local.sending}
			send={submit}
			label={`Message ${agent.name}`}
			action="Send"
			chat
		>
			<SpeechMicButton
				disabled={local.sending}
				label={`Dictate to ${agent.name}`}
				onTranscript={(spoken) => (local.input = appendDictationText(local.input, spoken))}
				onStatus={(message) => (local.dictationStatus = message)}
			/>
		</MessageBox>
		{#if local.failed}<hx-p role="alert"
				>Message not confirmed. Check the conversation before trying again.</hx-p
			>{/if}
		{#if local.dictationStatus}<hx-p class="hp-chat-sub" role="status">{local.dictationStatus}</hx-p
			>{/if}
	{/key}
</hx-aside>
