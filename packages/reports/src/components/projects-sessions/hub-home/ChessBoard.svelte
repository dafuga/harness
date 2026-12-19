<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import EmptyState from '$reports/components/explorer-ui/explorer-kit/EmptyState.svelte';
	import Notice from '$reports/components/explorer-ui/explorer-kit/Notice.svelte';
	import Pill from '$reports/components/explorer-ui/explorer-kit/Pill.svelte';
	import {
		isSameChessMove,
		nextMoveFocusIndex,
		normalizeChessMove,
		validateChessMove
	} from './ChessBoard';
	import type { ChessBoardMove, ChessBoardProps } from './ChessBoard.types';
	import HubChessBoard from './HubChessBoard.svelte';
	import { parseFen } from './hubChessFen';

	let {
		position = null,
		fen = null,
		lastMove = null,
		yourMove = null,
		suggestedMoves = [],
		caption,
		unavailableMessage = 'Chess position unavailable.',
		onMovePicked
	}: ChessBoardProps = $props();

	let picked = $state<{ fen: string; move: ChessBoardMove } | undefined>(undefined);
	let rejected = $state<{ fen: string; reason: string } | undefined>(undefined);

	const activeFen = $derived((position ?? fen ?? '').trim());
	const parsedPosition = $derived(activeFen ? parseFen(activeFen) : undefined);
	const propYourMove = $derived(validateChessMove(activeFen, yourMove).move);

	$effect.pre(() => {
		if (picked && picked.fen !== activeFen) picked = undefined;
		if (rejected && rejected.fen !== activeFen) rejected = undefined;
	});

	const selectedMove = $derived(picked?.fen === activeFen ? picked.move : propYourMove);
	const rejectedReason = $derived(rejected?.fen === activeFen ? rejected.reason : undefined);
	const normalizedSuggestions = $derived(
		suggestedMoves
			.map((entry) => normalizeChessMove(entry))
			.filter((entry): entry is ChessBoardMove => Boolean(entry))
	);

	function pickMove(candidate: ChessBoardMove): void {
		const validation = validateChessMove(activeFen, candidate);
		if (!validation.legal || !validation.move) {
			rejected = {
				fen: activeFen,
				reason: validation.reason ?? `Move ${candidate.san} is not legal in this position.`
			};
			return;
		}
		rejected = undefined;
		picked = { fen: activeFen, move: validation.move };
		void onMovePicked?.(validation.move);
	}

	function handleSuggestionKeydown(event: KeyboardEvent, index: number): void {
		const nextIndex = nextMoveFocusIndex(index, event.key, normalizedSuggestions.length);
		if (nextIndex === undefined) return;
		event.preventDefault();
		const target = event.currentTarget as HTMLElement | null;
		const group = target?.closest('[data-chess-suggestions]');
		const buttons = group?.querySelectorAll<HTMLButtonElement>('button[data-move-san]');
		buttons?.[nextIndex]?.focus();
	}
</script>

<hx-section
	class="cb-root"
	aria-label="Chess board"
	data-harness-component="chess-board"
	data-state={parsedPosition ? 'ready' : 'unavailable'}
>
	{#if parsedPosition}
		<HubChessBoard fen={activeFen} lastMove={lastMove ?? undefined} {caption} />

		{#if lastMove || selectedMove}
			<hx-div class="cb-status" aria-live="polite">
				{#if lastMove}
					<Pill variant="compact" tone="cb-pill" label={`Last move ${lastMove.san}`}>
						Last move: {lastMove.san}
					</Pill>
				{/if}
				{#if selectedMove}
					<Pill
						variant="compact"
						tone="cb-pill cb-pill-picked"
						state="selected"
						label={`Your move ${selectedMove.san}`}
					>
						Your move: {selectedMove.san}
					</Pill>
				{/if}
			</hx-div>
		{/if}

		{#if normalizedSuggestions.length > 0}
			<hx-div
				class="cb-suggestions"
				role="group"
				aria-label="Suggested moves"
				data-chess-suggestions="true"
			>
				{#each normalizedSuggestions as suggestion, index (`${suggestion.san}-${suggestion.from ?? ''}-${suggestion.to ?? ''}-${index}`)}
					{@const active = isSameChessMove(selectedMove, suggestion)}
					<hx-button
						type="button"
						class="cb-move-btn"
						aria-pressed={active ? 'true' : 'false'}
						data-selected={active ? 'true' : 'false'}
						data-move-san={suggestion.san}
						data-move-from={suggestion.from}
						data-move-to={suggestion.to}
						onclick={() => pickMove(suggestion)}
						onkeydown={(event) => handleSuggestionKeydown(event, index)}
					>
						<hx-span class="cb-move-san">{suggestion.label ?? suggestion.san}</hx-span>
						{#if suggestion.note}
							<hx-span class="cb-move-note">{suggestion.note}</hx-span>
						{/if}
					</hx-button>
				{/each}
			</hx-div>
		{/if}

		{#if rejectedReason}
			<Notice role="alert" className="cb-rejected" component="chess-board-rejected">
				{rejectedReason}
			</Notice>
		{/if}
	{:else}
		<EmptyState role="status" className="cb-unavailable" component="chess-board-unavailable">
			{unavailableMessage}
		</EmptyState>
	{/if}
</hx-section>

<style>
	.cb-root {
		display: grid;
		gap: var(--hx-space-10);
		min-width: 0;
		max-width: 100%;
		color: var(--hx-color-text);
		font-size: var(--hx-type-size-sm);
	}

	.cb-status,
	.cb-suggestions {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--hx-space-8);
		min-width: 0;
	}

	.cb-root :global(.cb-pill) {
		padding: var(--hx-space-2) var(--hx-space-8);
		border-radius: var(--hx-radius-pill);
		background: var(--hx-color-background);
		color: var(--hx-color-text-supporting);
		font-size: var(--hx-type-size-xs);
	}

	.cb-root :global(.cb-pill-picked) {
		background: var(--hx-color-primary-soft);
		color: var(--hx-color-primary);
	}

	.cb-move-btn {
		display: inline-flex;
		align-items: center;
		gap: var(--hx-space-6);
		min-width: 2.75rem;
		min-height: 2.75rem;
		padding: var(--hx-space-6) var(--hx-space-12);
		border: var(--hx-border-thin) solid var(--hx-color-border-strong);
		border-radius: var(--hx-radius-control);
		background: var(--hx-color-surface-raised);
		color: var(--hx-color-text);
		font: inherit;
		font-size: var(--hx-type-size-xs);
		cursor: pointer;
	}

	.cb-move-btn[data-selected='true'] {
		border-color: var(--hx-color-primary);
		background: var(--hx-color-primary-soft);
		color: var(--hx-color-primary);
	}

	.cb-move-btn:focus-visible {
		outline: var(--hx-border-thick) solid var(--hx-color-primary);
		outline-offset: var(--hx-space-2);
	}

	.cb-move-san {
		font-weight: var(--hx-style-weight-semibold);
	}

	.cb-move-note {
		color: var(--hx-color-text-muted);
	}

	.cb-root :global(.cb-rejected) {
		margin: 0;
		padding: var(--hx-space-8);
		border-radius: var(--hx-radius-control);
		background: var(--hx-color-error-soft);
		color: var(--hx-color-error);
		font-size: var(--hx-type-size-xs);
	}

	.cb-root :global(.cb-unavailable) {
		margin: 0;
		color: var(--hx-color-text-muted);
		font-size: var(--hx-type-size-xs);
	}
</style>
