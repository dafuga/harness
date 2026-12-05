<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_djw2xpgls2 -->
<script module lang="ts">
	export const example = { snooze: false, label: 'Mark done' };
</script>

<script lang="ts">
	let {
		snooze = false,
		label,
		onclick
	}: {
		snooze?: boolean;
		label: string;
		onclick?: (event: MouseEvent) => void;
	} = $props();
</script>

<hx-button
	class="icon-action"
	type="button"
	aria-label={label}
	data-variant={snooze ? 'snooze' : 'done'}
	{onclick}
>
	{#if snooze}
		<hx-svg class="icon" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
			<hx-svg-circle cx="8" cy="8" r="5.5" />
			<hx-svg-path d="M8 5.2V8l2 1.4" />
		</hx-svg>
	{:else}
		<hx-svg class="icon" viewBox="0 0 16 16" aria-hidden="true" focusable="false">
			<hx-svg-path d="M3.5 8.5 6.5 11.5 12.5 4.5" />
		</hx-svg>
	{/if}
</hx-button>

<style>
	.icon-action {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		box-sizing: border-box;
		width: var(--hx-space-28);
		height: var(--hx-space-28);
		padding: 0;
		border: var(--hx-border-thin) solid var(--hx-color-border-strong);
		border-radius: var(--hx-radius-pill);
		background: var(--hx-color-surface);
		font-family: var(--hx-font-family-sans);
		font-size: var(--hx-type-size-xs);
		color: var(--hx-color-text-muted);
	}

	.icon {
		width: var(--hx-space-16);
		height: var(--hx-space-16);
		fill: none;
		stroke: currentColor;
		stroke-width: 1;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
</style>
