<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = { label: 'Project name' };
</script>

<script lang="ts">
	import TextInput from '../shared-primitives/TextInput.svelte';

	let { label, value = $bindable('') }: { label: string; value?: string } = $props();
</script>

<hx-label
	class="project-name-field"
	data-harness-component="hub-new-project-dialog-project-name-field"
>
	<hx-span class="project-name-label">{label}</hx-span>
	<hx-div class="project-name-control">
		<TextInput bind:value />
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
		width: 472px;
		height: 40px;
	}

	@media (max-width: 600px) {
		.project-name-field {
			padding: 0 20px;
		}

		.project-name-field .project-name-control {
			padding-left: 15px;
		}

		.project-name-field .project-name-control :global(.text-input) {
			width: 320px;
			height: 50px;
			border-radius: 12px;
			font-size: 16px;
		}
	}
</style>
