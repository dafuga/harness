<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_svh2qm42vz -->
<script module lang="ts">
	export const example = { label: 'All', selected: true };
</script>

<script lang="ts">
	let { label, selected }: { label: string; selected: boolean } = $props();
</script>

<hx-button class="filter-option" type="button" aria-pressed={selected}>{label}</hx-button>

<style>
	.filter-option {
		box-sizing: border-box;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		min-width: 0;
		min-height: 0;
		height: 32px;
		margin: 0;
		padding: 6px 14px;
		border: 1px solid var(--hx-color-info-line);
		border-radius: var(--hx-radius-pill);
		background: var(--hx-color-surface-raised);
		color: var(--hx-color-text);
		font-size: 13px;
		font-weight: 600;
		line-height: 18px;
		white-space: nowrap;
	}
</style>
