<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = { label: 'Save' };
</script>

<script lang="ts">
	import SaveButton from '../shared-primitives/SaveButton.svelte';

	let { label }: { label: string } = $props();
</script>

<hx-div class="save-action" data-harness-component="hub-notification-settings-dialog-save-action">
	<SaveButton {label} />
</hx-div>

<style>
	.save-action {
		display: flex;
		align-items: center;
		justify-content: flex-end;
	}

	@media (max-width: 600px) {
		.save-action {
			justify-content: stretch;
			padding: 0 20px;
		}

		.save-action :global([data-harness-component='save-button']) {
			width: 100%;
			height: 48px;
		}
	}
</style>
