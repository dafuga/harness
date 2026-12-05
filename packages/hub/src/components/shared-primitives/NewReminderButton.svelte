<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_n3fleft7gx -->
<script module lang="ts">
	export const example = { label: 'New reminder' };
</script>

<script lang="ts">
	let { label }: { label: string } = $props();
</script>

<hx-button type="button" class="new-reminder-button">{label}</hx-button>

<style>
	.new-reminder-button {
		box-sizing: border-box;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 133px;
		height: 42px;
		min-width: 0;
		margin: 0;
		padding: 0 14px;
		border: 1px solid var(--hx-color-indirect);
		border-radius: 6px;
		background: var(--hx-color-surface);
		color: var(--hx-color-text);
		font: inherit;
		font-size: 13px;
		font-weight: 600;
		line-height: 1;
		white-space: nowrap;
		cursor: pointer;
	}
</style>
