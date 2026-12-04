<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = { label: 'Daily' };
</script>

<script lang="ts">
	let { label, showIcon = true }: { label: string; showIcon?: boolean } = $props();
</script>

<hx-span data-harness-component="frequency-tag" class="frequency-tag">
	{#if showIcon}
		<hx-svg class="frequency-tag-icon" viewBox="0 0 16 16" aria-hidden="true">
			<hx-svg-path
				d="M2.5 8a5.5 5.5 0 0 1 9.6-3.7M13.5 8a5.5 5.5 0 0 1-9.6 3.7M12.5 1.8v2.7H9.8M3.5 14.2v-2.7h2.7"
			/>
		</hx-svg>
	{/if}
	<hx-span class="frequency-tag-label">{label}</hx-span>
</hx-span>

<style>
	.frequency-tag {
		box-sizing: border-box;
		display: inline-flex;
		align-items: center;
		gap: var(--hx-space-4);
		height: 16px;
		min-width: 0;
		margin: 0;
		padding: 0;
		border: 0;
		background: none;
		color: var(--hx-color-text-muted);
		font-size: 12px;
		font-weight: 400;
		line-height: 16px;
		white-space: nowrap;
	}

	.frequency-tag-icon {
		box-sizing: border-box;
		flex: none;
		width: 16px;
		height: 16px;
		margin: 0;
		padding: 0;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.5;
		stroke-linecap: round;
		stroke-linejoin: round;
	}

	.frequency-tag-label {
		display: inline-block;
		color: inherit;
		font-size: inherit;
		font-weight: inherit;
		line-height: inherit;
		white-space: nowrap;
	}
</style>
