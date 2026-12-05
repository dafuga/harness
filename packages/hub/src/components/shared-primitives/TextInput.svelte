<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_pnfd3eekmj -->
<script module lang="ts">
	export const example = {};
</script>

<script lang="ts">
	let {
		value = $bindable(''),
		maxlength,
		required
	}: { value?: string; maxlength?: number; required?: boolean } = $props();
</script>

<hx-input-text
	class="text-input"
	bind:value
	{maxlength}
	{required}
	data-harness-component="text-input"
/>

<style>
	.text-input {
		box-sizing: border-box;
		width: 100%;
		max-width: 470px;
		height: 42px;
		margin: 0;
		padding: 0px 12px 0px 12px;
		background: var(--hx-color-surface-card);
		border: 1px solid var(--hx-color-surface-card-line);
		border-radius: 8px;
		font: inherit;
	}
</style>
