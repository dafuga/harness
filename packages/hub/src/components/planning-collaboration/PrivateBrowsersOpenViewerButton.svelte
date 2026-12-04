<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_tkcjdhaqxi -->
<script module lang="ts">
	export const example = { label: 'Open viewer' };
</script>

<script lang="ts">
	import LabeledIconButton from '../shared-primitives/LabeledIconButton.svelte';

	let { label }: { label: string } = $props();
</script>

<hx-div
	class="private-browsers-open-viewer-button"
	data-harness-component="private-browsers-open-viewer-button"
>
	<LabeledIconButton {label} />
</hx-div>

<style>
	.private-browsers-open-viewer-button {
		display: inline-flex;
		max-width: 100%;
	}

	@media (max-width: 600px) {
		.private-browsers-open-viewer-button {
			display: none;
		}
	}
</style>
