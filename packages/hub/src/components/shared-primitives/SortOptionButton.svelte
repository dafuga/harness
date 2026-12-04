<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_fzpvjdsort -->
<script module lang="ts">
	export const example = { label: 'Soonest first', selected: true };
</script>

<script lang="ts">
	let { label, selected }: { label: string; selected: boolean } = $props();
</script>

<hx-button class="sort-option-button" type="button" aria-pressed={selected}>{label}</hx-button>

<style>
	.sort-option-button {
		box-sizing: border-box;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		min-width: 0;
		min-height: 0;
		height: 26px;
		margin: 0;
		padding: 6px 14px;
		border: 0;
		border-radius: 7px;
		background: var(--hx-color-surface-card);
		color: var(--hx-color-text-dialog);
		font-size: 12px;
		font-weight: 700;
		line-height: 14px;
		white-space: nowrap;
	}
</style>
