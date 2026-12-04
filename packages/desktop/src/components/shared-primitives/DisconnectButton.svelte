<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = { label: 'Disconnect' };
</script>

<script lang="ts">
	let { label }: { label: string } = $props();
</script>

<hx-button type="button" class="disconnect-button">{label}</hx-button>

<style>
	.disconnect-button {
		box-sizing: border-box;
		height: 38px;
		min-width: 0;
		margin: 0;
		padding: 0 var(--hx-space-18) 0 var(--hx-space-18);
		border: var(--hx-border-thin) solid var(--hx-color-surface-card-line);
		border-radius: var(--hx-radius-small);
		background: var(--hx-color-surface-card);
		color: var(--hx-color-text-dialog);
		font: inherit;
		font-size: var(--hx-type-size-sm);
		font-weight: var(--hx-style-weight-bold);
		line-height: 1;
		white-space: nowrap;
		cursor: pointer;
	}
</style>
