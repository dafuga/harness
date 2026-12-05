<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = { label: 'Turn off on this device' };
</script>

<script lang="ts">
	let { label, onclick }: { label: string; onclick?: (event: MouseEvent) => void } = $props();
</script>

<hx-button class="turn-off-button" type="button" data-harness-component="turn-off-button" {onclick}>
	<hx-svg
		class="turn-off-icon"
		viewBox="0 0 24 24"
		fill="none"
		stroke="currentColor"
		stroke-width="2"
		stroke-linecap="round"
		stroke-linejoin="round"
		aria-hidden="true"
	>
		<hx-svg-path d="M13.7 21a2 2 0 0 1-3.4 0" />
		<hx-svg-path d="M18.6 13A17 17 0 0 1 18 8" />
		<hx-svg-path d="M6.3 6.3A6 6 0 0 0 6 8c0 7-3 9-3 9h14" />
		<hx-svg-path d="M18 8a6 6 0 0 0-9.3-5" />
		<hx-svg-path d="M2 2l20 20" />
	</hx-svg>
	<hx-span class="turn-off-label">{label}</hx-span>
</hx-button>

<style>
	.turn-off-button {
		box-sizing: border-box;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 6px;
		width: 195px;
		height: 36px;
		margin: 0;
		padding: 0 16px;
		border: 1px solid var(--hx-color-border-strong);
		border-radius: 8px;
		background: var(--hx-color-surface-card);
		color: var(--hx-color-text-dialog);
		font: inherit;
		font-size: 13px;
		font-weight: 600;
		line-height: 1;
		white-space: nowrap;
		cursor: pointer;
	}

	.turn-off-icon {
		flex: 0 0 16px;
		width: 16px;
		height: 16px;
	}

	.turn-off-label {
		white-space: nowrap;
	}
</style>
