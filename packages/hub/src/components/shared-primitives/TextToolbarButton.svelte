<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_hztkj6od7b -->
<script module lang="ts">
	export const example = { label: 'Take over' };
</script>

<script lang="ts">
	let { label }: { label: string } = $props();
</script>

<hx-button class="text-toolbar-button" type="button" data-harness-component="text-toolbar-button"
	>{label}</hx-button
>

<style>
	.text-toolbar-button {
		box-sizing: border-box;
		display: inline-flex;
		align-items: center;
		justify-content: flex-start;
		width: 96px;
		min-width: 0;
		height: 34px;
		min-height: 0;
		margin: 0;
		padding: 0 16px;
		border: none;
		border-radius: 8px;
		background: var(--hx-gold);
		color: var(--hx-color-primary-contrast);
		font-size: 14px;
		font-weight: 600;
		line-height: 1;
		white-space: nowrap;
		-webkit-font-smoothing: antialiased;
		cursor: pointer;
	}
</style>
