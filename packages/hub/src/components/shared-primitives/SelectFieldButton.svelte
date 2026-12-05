<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_zmxpbp7tey -->
<script module lang="ts">
	export const example = { label: 'Choose a repository' };
</script>

<script lang="ts">
	let {
		label,
		onclick
	}: {
		label: string;
		onclick?: (event: MouseEvent) => void;
	} = $props();
</script>

<hx-button
	type="button"
	class="select-field-button"
	data-harness-component="select-field-button"
	{onclick}
>
	<hx-span class="select-field-label">{label}</hx-span>
	<hx-svg
		class="select-field-icon"
		viewBox="0 0 12 12"
		fill="none"
		stroke="currentColor"
		stroke-width="1.5"
		stroke-linecap="round"
		stroke-linejoin="round"
		aria-hidden="true"
	>
		<hx-svg-path d="M2.5 4.5L6 8l3.5-3.5" />
	</hx-svg>
</hx-button>

<style>
	.select-field-button {
		box-sizing: border-box;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		width: 100%;
		max-width: 470px;
		height: 42px;
		min-width: 0;
		margin: 0;
		padding: 0 12px;
		background: var(--hx-color-surface-card);
		border: var(--hx-border-thin) solid var(--hx-color-surface-card-line);
		border-radius: var(--hx-radius-small);
		color: var(--hx-color-text-muted);
		font-family: inherit;
		font-size: 14px;
		font-weight: 400;
		line-height: 1;
		cursor: pointer;
	}

	.select-field-label {
		display: block;
		min-width: 0;
		overflow: hidden;
		text-align: left;
		white-space: nowrap;
		text-overflow: ellipsis;
	}

	.select-field-icon {
		display: block;
		flex: 0 0 12px;
		width: 12px;
		height: 12px;
		color: var(--hx-color-text-muted);
	}
</style>
