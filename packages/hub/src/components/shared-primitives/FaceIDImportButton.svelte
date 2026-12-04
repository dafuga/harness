<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = { label: 'Import with Face ID' };
</script>

<script lang="ts">
	let { label }: { label: string } = $props();
</script>

<hx-button type="button" class="face-id-import">{label}</hx-button>

<style>
	.face-id-import {
		box-sizing: border-box;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 471px;
		max-width: 100%;
		height: 46px;
		min-width: 0;
		margin: 0;
		padding: 12px 16px 12px 16px;
		border: 1px solid var(--hx-gold);
		border-radius: 10px;
		background: var(--hx-gold);
		color: var(--hx-color-primary-contrast);
		font-size: 15px;
		font-weight: 700;
		line-height: 20px;
		white-space: nowrap;
		cursor: pointer;
	}
</style>
