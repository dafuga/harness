<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<!-- @harness-uid u_3suyvea6t3 -->
<script lang="ts">
	import '../../../lib/styles/hub-home/personal-send-chess.css';
	import { isLightSquare, parseFen, pieceGlyph, pieceLabel } from './hubChessFen';

	let {
		fen,
		lastMove,
		caption
	}: {
		fen: string;
		lastMove?: { from?: string; to: string; san: string };
		caption?: string;
	} = $props();

	const position = $derived(parseFen(fen));
	const highlighted = $derived(
		new Set([lastMove?.from, lastMove?.to].filter((square): square is string => Boolean(square)))
	);
	const description = $derived(
		position
			? `Chess board, ${position.turn} to move${lastMove ? `, after ${lastMove.san}` : ''}.`
			: 'Chess position unavailable.'
	);
</script>

<hx-figure class="chess-figure">
	{#if position}
		<hx-div class="chess-board" role="img" aria-label={description}>
			{#each position.ranks as rank (rank[0].square)}
				{#each rank as cell (cell.square)}
					<hx-span
						class="chess-square"
						data-square={cell.square}
						data-tone={isLightSquare(cell.square) ? 'light' : 'dark'}
						data-highlight={highlighted.has(cell.square) ? 'true' : 'false'}
						data-piece={cell.piece ? pieceLabel(cell.piece) : undefined}
						aria-hidden="true">{cell.piece ? pieceGlyph(cell.piece) : ''}</hx-span
					>
				{/each}
			{/each}
		</hx-div>
	{:else}
		<hx-p class="chess-fallback">{description}</hx-p>
	{/if}
	{#if caption}<hx-figcaption class="chess-caption">{caption}</hx-figcaption>{/if}
</hx-figure>
