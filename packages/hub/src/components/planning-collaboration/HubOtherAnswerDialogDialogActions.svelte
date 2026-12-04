<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = {
		cancelLabel: 'Cancel',
		sendLabel: 'Send answer',
		empty: true,
		busy: false
	};
</script>

<script lang="ts">
	import TextButton from '../shared-primitives/TextButton.svelte';

	let {
		cancelLabel,
		sendLabel,
		empty,
		busy,
		oncancel
	}: {
		cancelLabel: string;
		sendLabel: string;
		empty: boolean;
		busy: boolean;
		oncancel?: (event: MouseEvent) => void;
	} = $props();
</script>

<hx-footer class="dialog-actions" data-harness-component="hub-other-answer-dialog-dialog-actions">
	<hx-div class="action action-cancel">
		<TextButton label={cancelLabel} appearance="neutral" type="button" {busy} onclick={oncancel} />
	</hx-div>
	<hx-div class="action action-send">
		<TextButton label={sendLabel} appearance="primary" type="submit" disabled={empty} {busy} />
	</hx-div>
</hx-footer>

<style>
	.dialog-actions {
		box-sizing: border-box;
		display: flex;
		align-items: center;
		justify-content: flex-end;
		gap: 8px;
		width: 100%;
		margin: 0;
		padding: 16px 24px;
		border-top: 1px solid var(--hx-color-option-line);
		background: var(--hx-color-surface);
	}

	/* Map the TextButton's theme tokens onto this design's light-theme colours. */
	.action-cancel {
		--hx-text-button-width: 84px;
		--hx-text-button-height: 40px;
		--hx-color-border-strong: var(--hx-color-surface-card-line);
		--hx-color-text: var(--hx-color-text-dialog);
	}

	.action-send {
		--hx-text-button-width: 125px;
		--hx-text-button-height: 40px;
		--hx-color-primary-fill: var(--hx-color-primary);
		--hx-color-primary-ink: var(--hx-color-primary-contrast);
	}

	@media (max-width: 600px) {
		.dialog-actions {
			padding: 16px 20px;
		}

		.action {
			flex: 1 1 0;
			min-width: 0;
		}

		.action-cancel,
		.action-send {
			--hx-text-button-width: 100%;
			--hx-text-button-height: 48px;
		}
	}
</style>
