<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_roeyrb6ohj -->
<script module lang="ts">
	export const example = { label: 'Project name' };
</script>

<script lang="ts">
	import TextInput from '../shared-primitives/TextInput.svelte';

	let {
		label,
		value = $bindable(''),
		maxlength
	}: { label: string; value?: string; maxlength?: number } = $props();
</script>

<hx-label
	class="project-name-field"
	data-harness-component="hub-new-project-dialog-project-name-field"
>
	<hx-span class="project-name-label">{label}</hx-span>
	<hx-div class="project-name-control">
		<TextInput bind:value {maxlength} required />
	</hx-div>
</hx-label>

<style>
	.project-name-field {
		display: flex;
		flex-direction: column;
		gap: 8px;
		margin: 0;
	}

	.project-name-label {
		align-self: flex-start;
		font-size: 13px;
		line-height: 18px;
		font-weight: 600;
		white-space: nowrap;
		color: var(--hx-color-text-dialog);
	}

	.project-name-field .project-name-control :global(.text-input) {
		width: 100%;
		height: 42px;
		padding: 0 12px;
		color: var(--hx-color-text-dialog);
		font-size: 14px;
	}

	@media (max-width: 600px) {
		.project-name-label {
			color: var(--hx-color-text-supporting);
		}

		.project-name-field .project-name-control :global(.text-input) {
			height: 52px;
			padding: 0 14px;
			border-color: var(--hx-color-option-line);
			border-radius: 12px;
			background: var(--hx-color-option);
			font-size: 16px;
		}
	}
</style>
