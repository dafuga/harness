<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = { label: 'Get a new code' };
</script>

<script lang="ts">
	import TextButton from '../shared-primitives/TextButton.svelte';

	let { label }: { label: string } = $props();
</script>

<hx-div class="get-new-code" data-harness-component="new-device-code-get-new-code-action">
	<TextButton {label} />
</hx-div>

<style>
	.get-new-code {
		display: block;
	}

	@media (max-width: 600px) {
		.get-new-code :global(hx-button.text-button) {
			width: 100%;
			min-width: 0;
			height: 48px;
		}
	}
</style>
