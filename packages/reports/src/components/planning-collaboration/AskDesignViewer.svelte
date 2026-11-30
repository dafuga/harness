<!-- @harness-tier organism -->
<!-- @harness-atoms ../shared-primitives/atoms -->
<!-- @harness-uid u_nyelwa27z5 -->
<script lang="ts">
	import type { AskDesignViewerProps } from './AskDesignViewer.types';
	import { fullScale, maxScale } from '../../utils/planning-collaboration/fitView';
	import SandboxedArtboard from './design-canvas/SandboxedArtboard.svelte';

	let { canvas, votes }: AskDesignViewerProps = $props();
	let index = $state(0);
	let zoom = $state(1);
	let width = $state(0);
	let height = $state(0);
	let viewport: HTMLElement;
	let touch: Touch | undefined;
	const board = $derived(canvas.boards[index]);
	const fit = $derived(board && width && height ? fullScale(board, { width, height }) : 1);
	const scale = $derived(Math.min(maxScale, fit * zoom));
	const theme = globalThis.document?.documentElement.dataset.theme === 'light' ? 'light' : 'dark';

	function fitScreen() {
		zoom = 1;
		viewport.scrollTo(0, 0);
	}

	function turn(direction: number) {
		index = Math.min(canvas.boards.length - 1, Math.max(0, index + direction));
		fitScreen();
	}

	function watchSwipe(node: HTMLElement) {
		const stop = new AbortController();
		const { signal } = stop;
		node.addEventListener(
			'touchstart',
			(event) => {
				touch = event.touches.length === 1 ? event.touches[0] : undefined;
			},
			{ signal }
		);
		node.addEventListener('touchend', swipe, { signal });
		node.addEventListener('touchcancel', () => (touch = undefined), { signal });
		return () => stop.abort();
	}

	function swipe(event: TouchEvent) {
		const start = touch;
		touch = undefined;
		const end = Array.from(event.changedTouches).find(
			(point) => point.identifier === start?.identifier
		);
		if (!start || !end || zoom !== 1) return;
		const x = end.clientX - start.clientX;
		const y = end.clientY - start.clientY;
		if (Math.abs(x) >= 48 && Math.abs(x) > Math.abs(y)) turn(x < 0 ? 1 : -1);
	}
</script>

{#snippet thumb(up: boolean)}
	<hx-svg
		viewBox="0 0 24 24"
		width="20"
		height="20"
		fill="none"
		stroke="currentColor"
		stroke-width="2"
		aria-hidden="true"
		class:thumb-down={!up}
	>
		<hx-svg-path
			d="M7 10v11H3V10h4Zm0 10 4 1h7a2 2 0 0 0 2-1.6l1-6a2 2 0 0 0-2-2.4h-5l1-4c.4-2-1-3-2.5-3L7 10"
		/>
	</hx-svg>
{/snippet}

<hx-section
	class="ask-design-viewer"
	aria-label={canvas.title}
	data-harness-component="planning-collaboration-ask-design-viewer"
>
	{#if board}
		<hx-div class="ask-design-controls" role="group" aria-label="Screen controls">
			<hx-div class="ask-design-title" aria-live="polite">
				{index + 1} / {canvas.boards.length} · {board.title}
			</hx-div>
			<hx-button
				type="button"
				aria-label="Previous screen"
				disabled={index === 0}
				onclick={() => turn(-1)}>←</hx-button
			>
			<hx-button
				type="button"
				aria-label="Next screen"
				disabled={index === canvas.boards.length - 1}
				onclick={() => turn(1)}>→</hx-button
			>
			<hx-button
				type="button"
				aria-label="Zoom out"
				disabled={zoom === 1}
				onclick={() => (zoom = Math.max(1, zoom / 1.5))}>−</hx-button
			>
			<hx-button
				type="button"
				aria-label="Zoom in"
				disabled={scale >= maxScale}
				onclick={() => (zoom *= 1.5)}>+</hx-button
			>
			<hx-button type="button" aria-label="Fit screen" disabled={zoom === 1} onclick={fitScreen}
				>Fit</hx-button
			>
			{#if votes}
				<hx-button
					type="button"
					aria-label="Approve this screen"
					aria-pressed={votes.get(index + 1) === true}
					onclick={() => votes?.set(index + 1, true)}>{@render thumb(true)}</hx-button
				>
				<hx-button
					type="button"
					aria-label="Request changes to this screen"
					aria-pressed={votes.get(index + 1) === false}
					onclick={() => votes?.set(index + 1, false)}>{@render thumb(false)}</hx-button
				>
			{/if}
		</hx-div>
	{/if}
	<!-- svelte-ignore a11y_no_noninteractive_tabindex (Zoomed artboards are keyboard-scrollable.) -->
	<hx-div
		class="ask-design-viewport"
		class:fit={zoom === 1}
		role="region"
		aria-label="Artboard"
		tabindex="0"
		bind:this={viewport}
		bind:clientWidth={width}
		bind:clientHeight={height}
		{@attach watchSwipe}
	>
		{#if !board}
			<hx-p>This canvas has no screens.</hx-p>
		{:else if board.problem}
			<hx-p>{board.problem}</hx-p>
		{:else}
			<hx-div class="ask-design-center">
				<hx-div
					class="ask-design-screen"
					style:width={`${board.width * scale}px`}
					style:height={`${board.height * scale}px`}
				>
					<hx-div style:transform={`scale(${scale})`}>
						{#key board.file}<SandboxedArtboard {board} {theme} />{/key}
					</hx-div>
				</hx-div>
			</hx-div>
		{/if}
	</hx-div>
</hx-section>

<style>
	.ask-design-viewer {
		display: flex;
		flex-direction: column;
		gap: var(--hx-space-8);
		height: 100%;
	}
	.ask-design-controls {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--hx-space-4);
	}
	.ask-design-title {
		flex: 1 0 100%;
		overflow-wrap: anywhere;
	}
	button {
		min-width: var(--hx-space-44);
		min-height: var(--hx-space-44);
		padding: 0 var(--hx-space-8);
		border: var(--hx-border-thin) solid var(--hx-color-border-strong);
		border-radius: var(--hx-radius-small);
		color: inherit;
		background: var(--hx-color-surface);
		cursor: pointer;
	}
	.thumb-down {
		transform: rotate(180deg);
	}
	button[aria-pressed='true'] {
		border-color: var(--hx-color-primary);
		background: var(--hx-color-primary-soft);
	}
	button:disabled {
		cursor: default;
		opacity: var(--hx-opacity-disabled);
	}
	.ask-design-viewport {
		flex: 1;
		min-height: 0;
		overflow: auto;
		overscroll-behavior: contain;
		background: var(--hx-color-background);
	}
	.ask-design-viewport.fit {
		touch-action: pan-y;
	}
	.ask-design-center {
		display: grid;
		place-items: center;
		width: max-content;
		min-width: 100%;
		min-height: 100%;
	}
	.ask-design-screen {
		overflow: hidden;
	}
	.ask-design-screen > div {
		transform-origin: top left;
	}
</style>
