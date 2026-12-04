<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = { label: 'Save' };
</script>

<script lang="ts">
	import TextButton from '../shared-primitives/TextButton.svelte';

	let {
		label,
		disabled = false,
		busy = false
	}: { label: string; disabled?: boolean; busy?: boolean } = $props();
</script>

<hx-div class="save-action" data-harness-component="hub-notification-settings-dialog-save-action">
	<TextButton {label} type="submit" {disabled} {busy} />
</hx-div>

<style>
	.save-action {
		--hx-text-button-width: 64px;
		--hx-text-button-height: 36px;
		--hx-text-button-font-size: 13px;
		display: flex;
		align-items: center;
		justify-content: flex-end;
	}

	.save-action :global([data-harness-component='text-button']) {
		min-width: 0;
		padding: 0 16px;
		border: 1px solid var(--hx-gold);
		border-radius: 8px;
		background: var(--hx-gold);
		color: var(--hx-color-primary-contrast);
		font-weight: 600;
	}

	@media (max-width: 600px) {
		.save-action {
			justify-content: stretch;
			padding: 0 20px;
			--hx-text-button-width: 100%;
			--hx-text-button-height: 48px;
		}
	}
</style>
