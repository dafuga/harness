<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_62vaqwn7r6 -->
<script module lang="ts">
	export const example = { cancelLabel: 'Cancel', addLabel: 'Add reminder', disabled: true };
</script>

<script lang="ts">
	import TextButton from '../shared-primitives/TextButton.svelte';

	let {
		cancelLabel,
		addLabel,
		disabled = false,
		busy = false,
		oncancel
	}: {
		cancelLabel: string;
		addLabel: string;
		disabled?: boolean;
		busy?: boolean;
		oncancel?: (event: MouseEvent) => void;
	} = $props();
</script>

<hx-div class="form-actions" data-harness-component="hub-new-reminder-dialog-form-actions">
	<TextButton label={cancelLabel} appearance="neutral" type="button" onclick={oncancel} />
	<TextButton label={addLabel} appearance="primary" type="submit" {disabled} {busy} />
</hx-div>

<style>
	.form-actions {
		box-sizing: border-box;
		display: flex;
		justify-content: flex-end;
		align-items: center;
		gap: 8px;
		width: 100%;
		padding: 4px;
	}

	.form-actions :global(button[type='button']) {
		--hx-text-button-width: 84px;
		--hx-color-border-strong: var(--hx-color-surface-card-line);
	}

	.form-actions :global(button[type='submit']) {
		--hx-text-button-width: 130px;
		--hx-text-button-font-size: 13.5px;
	}

	.form-actions :global(button) {
		border-radius: 8px;
	}

	/* The disabled palette already supplies its contrast against the dialog surface. */
	.form-actions :global(button[type='submit']:disabled) {
		border-color: transparent;
		background: var(--hx-color-chip-grey);
		color: var(--hx-color-text-paused);
		opacity: 1;
	}

	@media (max-width: 600px) {
		.form-actions {
			flex-direction: column;
			align-items: stretch;
			gap: 10px;
			padding: 0 20px;
		}

		.form-actions :global(button[type]) {
			--hx-text-button-width: 100%;
			--hx-text-button-height: 52px;
		}
	}
</style>
