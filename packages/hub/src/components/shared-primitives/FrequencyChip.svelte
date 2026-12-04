<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_mnq7qcf63f -->
<script module lang="ts">
	export const example = { label: 'Daily', leadingIcon: true };
</script>

<script lang="ts">
	let { label, leadingIcon }: { label: string; leadingIcon: boolean } = $props();
</script>

<hx-span class="frequency-chip" data-harness-component="frequency-chip">
	{#if leadingIcon}
		<hx-svg
			class="frequency-chip-icon"
			viewBox="0 0 16 16"
			fill="none"
			stroke="currentColor"
			stroke-width="1.6"
			stroke-linecap="round"
			stroke-linejoin="round"
			aria-hidden="true"
		>
			<hx-svg-path d="M2.5 7.5V6a2 2 0 0 1 2-2h8.5" />
			<hx-svg-path d="M11 2.5 13 4l-2 1.5" />
			<hx-svg-path d="M13.5 8.5V10a2 2 0 0 1-2 2H3" />
			<hx-svg-path d="M5 11.5 3 10l2-1.5" />
		</hx-svg>
	{/if}
	{label}
</hx-span>

<style>
	.frequency-chip {
		box-sizing: border-box;
		display: inline-flex;
		align-items: center;
		gap: var(--hx-space-4);
		min-width: 72px;
		max-width: 104px;
		height: 24px;
		margin: 0;
		padding: 0 var(--hx-space-10);
		border: var(--hx-border-thin) solid var(--hx-color-info-line);
		border-radius: var(--hx-radius-pill);
		background: var(--hx-color-surface-raised);
		color: var(--hx-color-chip-grey-text);
		font-size: var(--hx-type-size-xs);
		font-weight: var(--hx-style-weight-semibold);
		line-height: var(--hx-style-leading-none);
		white-space: nowrap;
	}

	.frequency-chip-icon {
		flex: none;
		width: var(--hx-space-13);
		height: var(--hx-space-13);
	}
</style>
