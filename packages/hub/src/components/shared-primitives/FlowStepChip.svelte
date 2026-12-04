<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = { label: 'Session' };
</script>

<script lang="ts">
	let { label }: { label: string } = $props();
</script>

<hx-div class="flow-step-chip" data-harness-component="flow-step-chip">
	<hx-span class="flow-step-chip-label">{label}</hx-span>
</hx-div>

<style>
	.flow-step-chip {
		box-sizing: border-box;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 106px;
		height: 41px;
		margin: 0;
		padding: 10px 8px;
		background: var(--hx-color-ask);
		border: 1px solid var(--hx-color-option-line);
		border-radius: 8px;
		color: var(--hx-color-text-dialog);
	}

	.flow-step-chip-label {
		margin: 0;
		font-size: 13px;
		font-weight: 600;
		line-height: 1.2;
		white-space: nowrap;
	}
</style>
