<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = {
		buttons: [{ label: 'Mac app coming soon' }, { label: 'Mac app coming soon' }]
	};
</script>

<script lang="ts">
	import ComingSoonButton from '../shared-primitives/ComingSoonButton.svelte';

	let { buttons }: { buttons: { label: string }[] } = $props();
</script>

<hx-div class="mac-app-download-button" data-harness-component="hub-about-mac-app-download-button">
	{#each buttons as button, index (index)}
		<hx-div class="mac-app-download-row">
			<ComingSoonButton label={button.label} />
		</hx-div>
	{/each}
</hx-div>

<style>
	.mac-app-download-button {
		box-sizing: border-box;
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: var(--hx-space-16);
		max-width: 100%;
	}

	.mac-app-download-row {
		box-sizing: border-box;
		display: inline-flex;
		max-width: 100%;
	}

	/* Phone artboard shows nothing of this section: hide it and take no room. */
	@media (max-width: 600px) {
		.mac-app-download-button {
			display: none;
		}
	}
</style>
