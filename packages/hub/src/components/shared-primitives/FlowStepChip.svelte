<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_rxfpesp2bz -->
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
		padding: var(--hx-space-10) var(--hx-space-8);
		background: var(--hx-color-ask);
		border: var(--hx-border-thin) solid var(--hx-color-option-line);
		border-radius: var(--hx-radius-small);
		color: var(--hx-color-text-dialog);
	}

	.flow-step-chip-label {
		margin: 0;
		font-size: var(--hx-type-size-compact);
		font-weight: var(--hx-style-weight-semibold);
		line-height: var(--hx-style-leading-tight);
		white-space: nowrap;
	}
</style>
