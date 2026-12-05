<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_xal572serb -->
<script module lang="ts">
	export const example = { label: 'New design' };
</script>

<script lang="ts">
	let {
		label,
		onclick,
		disabled = false
	}: { label: string; onclick?: () => void; disabled?: boolean } = $props();
</script>

<hx-button
	class="add-design-button"
	type="button"
	{onclick}
	{disabled}
	data-harness-component="add-design-button"
	><hx-svg
		class="add-design-icon"
		viewBox="0 0 24 24"
		fill="none"
		stroke="currentColor"
		stroke-width="2.2"
		stroke-linecap="round"
		aria-hidden="true"><hx-svg-path d="M12 5v14M5 12h14" /></hx-svg
	><hx-span class="add-design-label">{label}</hx-span></hx-button
>

<style>
	.add-design-button {
		box-sizing: border-box;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 6px;
		width: 137px;
		height: 34px;
		min-width: 0;
		min-height: 0;
		margin: 0;
		padding: 0 14px;
		background: var(--hx-color-surface);
		border: 1px solid var(--hx-color-info-line);
		border-radius: 8px;
		color: var(--hx-color-text);
		font-size: 13px;
		font-family: inherit;
		font-weight: var(--hx-style-weight-semibold);
		line-height: 1;
		white-space: nowrap;
	}
	.add-design-icon {
		box-sizing: border-box;
		display: block;
		flex: 0 0 14px;
		width: 14px;
		height: 14px;
		min-width: 0;
		min-height: 0;
		margin: 0;
		padding: 0;
		color: var(--hx-color-text);
	}
	.add-design-label {
		display: inline;
		color: var(--hx-color-text);
		font-size: 13px;
		font-weight: var(--hx-style-weight-semibold);
		white-space: nowrap;
	}
	@media (max-width: 640px) {
		.add-design-button {
			width: auto;
			min-height: 44px;
			padding: 0 16px;
			border-radius: 10px;
		}

		.add-design-icon {
			display: none;
		}

		.add-design-label {
			font-size: 14px;
		}
	}
</style>
