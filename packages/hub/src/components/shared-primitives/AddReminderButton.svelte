<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = { label: 'Add reminder' };
</script>

<script lang="ts">
	let { label }: { label: string } = $props();
</script>

<hx-button type="button" class="add-reminder-button">{label}</hx-button>

<style>
	.add-reminder-button {
		box-sizing: border-box;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 130px;
		min-width: 0;
		height: 40px;
		margin: 0;
		padding: 0 18px;
		border: 0;
		border-radius: 8px;
		background: var(--hx-color-chip-grey);
		color: var(--hx-color-text-paused);
		font-size: 13.5px;
		font-weight: 600;
		line-height: 1;
		white-space: nowrap;
		cursor: pointer;
	}
</style>
