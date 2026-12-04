<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = { label: 'Create project', disabled: false };
</script>

<script lang="ts">
	import TextButton from '../shared-primitives/TextButton.svelte';

	let {
		label,
		disabled,
		onclick
	}: {
		label: string;
		disabled: boolean;
		onclick?: (event: MouseEvent) => void;
	} = $props();
</script>

<hx-div
	class="create-project-button"
	data-harness-component="hub-new-project-dialog-create-project-button"
>
	<TextButton {label} type="button" {disabled} {onclick} />
</hx-div>

<style>
	.create-project-button {
		--hx-text-button-width: 100%;
		--hx-text-button-height: 44px;
		--hx-text-button-font-size: 15px;
		display: block;
		width: 100%;
	}

	.create-project-button :global(.text-button) {
		min-width: 0;
		padding: 1px 6px;
		border: none;
		border-radius: var(--hx-radius-small);
		background: var(--hx-color-chip-grey);
		color: var(--hx-color-text-muted);
	}

	@media (max-width: 600px) {
		.create-project-button {
			--hx-text-button-height: 52px;
		}
	}
</style>
