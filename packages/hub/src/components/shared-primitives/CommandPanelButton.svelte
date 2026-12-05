<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_bxnwsmmzzc -->
<script module lang="ts">
	export const example = { label: 'Command details' };
</script>

<script lang="ts">
	let { label, onclick }: { label: string; onclick?: () => void } = $props();
</script>

<hx-button
	class="command-panel-button"
	type="button"
	data-harness-component="command-panel-button"
	{onclick}
>
	<hx-svg
		class="command-panel-button-icon"
		viewBox="0 0 24 24"
		fill="none"
		stroke="currentColor"
		stroke-width="2"
		aria-hidden="true"
		focusable="false"
	>
		<hx-svg-path d="M6 9l6 6 6-6" />
	</hx-svg>
	<hx-span class="command-panel-button-label">{label}</hx-span>
</hx-button>

<style>
	button {
		display: flex;
		align-items: center;
		gap: 8px;
		box-sizing: border-box;
		width: 100%;
		min-width: 0;
		height: 39px;
		margin: 0;
		padding: 10px 12px 10px 12px;
		border: 1px solid var(--hx-color-surface-card-line);
		border-radius: 8px;
		background: var(--hx-color-surface);
		color: var(--hx-color-text);
		font: inherit;
		font-size: 14px;
		font-weight: 600;
		line-height: 17px;
		text-align: left;
		white-space: nowrap;
		cursor: pointer;
		appearance: none;
	}

	svg {
		flex: none;
		width: 16px;
		height: 16px;
		display: block;
	}

	span {
		display: block;
		min-width: 0;
		overflow: visible;
		white-space: nowrap;
		color: var(--hx-color-text);
	}
</style>
