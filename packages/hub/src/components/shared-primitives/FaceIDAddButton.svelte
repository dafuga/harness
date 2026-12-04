<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = {
		label: 'Add with Face ID'
	};
</script>

<script lang="ts">
	let { label }: { label: string } = $props();
</script>

<hx-button type="button" class="face-id-add-button">
	<hx-svg
		width="18"
		height="18"
		viewBox="0 0 18 18"
		fill="none"
		stroke="currentColor"
		stroke-width="1.8"
		stroke-linecap="round"
		stroke-linejoin="round"
		aria-hidden="true"><hx-svg-path d="M4 9.5l3.5 3.5L14 5.5" /></hx-svg
	>
	<hx-span>{label}</hx-span>
</hx-button>

<style>
	.face-id-add-button {
		box-sizing: border-box;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 8px;
		width: 583px;
		max-width: 100%;
		height: 46px;
		min-width: 0;
		min-height: 0;
		margin: 0;
		padding: 1px 6px;
		border: 1px solid var(--hx-color-surface-card-line);
		border-radius: 10px;
		background: var(--hx-color-surface-card);
		color: var(--hx-color-text-dialog);
		font: inherit;
		font-size: 14px;
		font-weight: 600;
		line-height: 1.2;
		white-space: nowrap;
		cursor: pointer;
	}
</style>
