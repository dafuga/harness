<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_egu6ng6ukd -->
<script module lang="ts">
	export const example = { label: 'Devices', caption: '3 paired', href: '#devices' };
</script>

<script lang="ts">
	import LabelValuePair from './LabelValuePair.svelte';

	let { label, caption, href }: { label: string; caption?: string; href: string } = $props();
</script>

<hx-a
	data-harness-component="destination-row"
	class="destination-row"
	{href}
	aria-label={caption ? `${label}, ${caption}` : undefined}
>
	<hx-div class="destination-row-text">
		<LabelValuePair label={caption ?? ''} value={label} />
	</hx-div>
	<hx-svg
		class="destination-row-icon"
		viewBox="0 0 16 16"
		fill="none"
		stroke="currentColor"
		stroke-width="1.5"
		stroke-linecap="round"
		stroke-linejoin="round"
		aria-hidden="true"
	>
		<hx-svg-path d="M6 3.5 10.5 8 6 12.5" />
	</hx-svg>
</hx-a>

<style>
	.destination-row {
		box-sizing: border-box;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		width: 100%;
		height: 67px;
		margin: 0;
		padding: 14px 20px;
		border: 0;
		border-top: 1px solid var(--hx-color-surface-card-line);
		border-radius: 0;
		background: var(--hx-color-surface);
		color: var(--hx-color-text);
		text-decoration: none;
	}

	.destination-row-text {
		box-sizing: border-box;
		display: block;
		min-width: 0;
		margin: 0;
		padding: 0;
	}

	/* The design sets the bold title above the muted caption; flip the pair's stacking here and leave its markup as built. */
	.destination-row-text :global([data-harness-component='label-value-pair']) {
		display: flex;
		flex-direction: column-reverse;
	}

	.destination-row-icon {
		box-sizing: border-box;
		flex: 0 0 auto;
		width: 14px;
		height: 14px;
		margin: 0;
		padding: 0;
		color: var(--hx-color-text-muted);
	}
</style>
