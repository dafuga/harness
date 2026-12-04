<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_whhflzaxbf -->
<script module lang="ts">
	export const example = { text: 'Needs you' };
</script>

<script lang="ts">
	let { text }: { text: string } = $props();
</script>

<hx-span class="status-chip" data-harness-component="status-chip">{text}</hx-span>

<style>
	.status-chip {
		display: inline-block;
		box-sizing: border-box;
		height: 19px;
		margin: 0;
		padding: 2px 9px;
		border: 0;
		border-radius: var(--hx-radius-pill);
		background: var(--hx-color-chip-need);
		color: var(--hx-color-error-ink);
		font-size: 11px;
		font-weight: 600;
		line-height: 15px;
		white-space: nowrap;
	}
</style>
