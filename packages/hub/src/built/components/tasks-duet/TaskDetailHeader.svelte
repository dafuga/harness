<script lang="ts">
	let {
		sectionLabel = 'Important',
		positionLabel = '',
		showBack = false,
		canPrev = false,
		canNext = false,
		onBack,
		onPrev,
		onNext
	}: {
		sectionLabel?: string;
		positionLabel?: string;
		showBack?: boolean;
		canPrev?: boolean;
		canNext?: boolean;
		onBack?: () => void;
		onPrev?: () => void;
		onNext?: () => void;
	} = $props();
</script>

<header class="duet-detail-bar">
	{#if showBack}
		<button type="button" class="duet-nav-btn" aria-label="Back to tasks" onclick={onBack}>←</button
		>
	{/if}
	<span class="duet-detail-section">{sectionLabel}</span>
	{#if positionLabel}
		<span class="duet-detail-pos">{positionLabel}</span>
	{/if}
	<div class="duet-detail-nav">
		<button
			type="button"
			class="duet-nav-btn"
			aria-label="Previous task"
			disabled={!canPrev}
			onclick={onPrev}
		>
			↑
		</button>
		<button
			type="button"
			class="duet-nav-btn"
			aria-label="Next task"
			disabled={!canNext}
			onclick={onNext}
		>
			↓
		</button>
	</div>
</header>

<style>
	.duet-detail-bar {
		display: flex;
		align-items: center;
		gap: var(--hx-space-8);
		min-height: var(--hx-space-50);
		padding: 0 var(--hx-space-16);
		border-bottom: var(--hx-border-thin) solid var(--hx-color-border);
	}

	.duet-detail-section {
		font-size: var(--hx-type-size-base);
		font-weight: var(--hx-style-weight-semibold);
	}

	.duet-detail-pos {
		font-size: var(--hx-type-size-sm);
		color: var(--hx-color-text-muted);
		margin-right: auto;
	}

	.duet-detail-nav {
		display: flex;
		gap: var(--hx-space-4);
		margin-left: auto;
	}

	.duet-nav-btn {
		display: grid;
		place-items: center;
		min-width: var(--hx-space-44);
		min-height: var(--hx-space-44);
		border: 0;
		border-radius: var(--hx-radius-pill);
		background: transparent;
		color: var(--hx-color-text-supporting);
		cursor: pointer;
	}

	.duet-nav-btn:disabled {
		opacity: var(--hx-opacity-disabled);
		cursor: default;
	}
</style>
