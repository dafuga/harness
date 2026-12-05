<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_45y4knljsp -->
<script module lang="ts">
	export const example = {
		label: 'Refresh requests'
	};
</script>

<script lang="ts">
	let { label }: { label: string } = $props();
</script>

<hx-button class="refresh-icon-button" type="button" aria-label={label} title={label}>
	<hx-svg
		class="refresh-icon-button-icon"
		viewBox="0 0 16 16"
		width="16"
		height="16"
		fill="none"
		stroke="currentColor"
		stroke-width="1.5"
		stroke-linecap="round"
		stroke-linejoin="round"
		aria-hidden="true"
		><hx-svg-path d="M13 8a5 5 0 1 1-1.5-3.5" /><hx-svg-path d="M13 2.5v3h-3" /></hx-svg
	>
</hx-button>

<style>
	.refresh-icon-button {
		box-sizing: border-box;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 32px;
		height: 32px;
		min-width: 32px;
		min-height: 32px;
		margin: 0;
		padding: 0;
		background: var(--hx-color-surface);
		border: 1px solid var(--hx-color-surface-card-line);
		border-radius: 8px;
		color: var(--hx-color-text);
		cursor: pointer;
	}

	.refresh-icon-button-icon {
		display: block;
		width: 16px;
		height: 16px;
	}
</style>
