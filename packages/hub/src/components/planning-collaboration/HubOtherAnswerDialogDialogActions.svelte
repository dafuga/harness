<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = { cancelLabel: 'Cancel', sendLabel: 'Send answer' };
</script>

<script lang="ts">
	import CancelButton from '../shared-primitives/CancelButton.svelte';
	import SendAnswerButton from '../shared-primitives/SendAnswerButton.svelte';

	let { cancelLabel, sendLabel }: { cancelLabel: string; sendLabel: string } = $props();
</script>

<hx-footer class="dialog-actions" data-harness-component="hub-other-answer-dialog-dialog-actions">
	<hx-div class="action action-cancel">
		<CancelButton label={cancelLabel} />
	</hx-div>
	<hx-div class="action action-send">
		<SendAnswerButton label={sendLabel} />
	</hx-div>
</hx-footer>

<style>
	.dialog-actions {
		box-sizing: border-box;
		display: flex;
		align-items: center;
		justify-content: flex-end;
		gap: 10px;
		width: 100%;
		margin: 0;
		padding: 16px 24px;
		border-top: 1px solid var(--hx-color-option-line);
		background: var(--hx-color-surface);
	}

	/* Map the composed buttons' theme tokens onto this design's light-theme colours. */
	.action-cancel {
		--hx-color-text: var(--hx-color-text-dialog);
	}

	.dialog-actions .action :global(button) {
		line-height: normal;
	}

	@media (max-width: 600px) {
		.dialog-actions {
			gap: 12px;
			padding: 16px 20px;
			border-top: 0;
			background: transparent;
		}

		.dialog-actions .action {
			flex: 1 1 0;
			min-width: 0;
		}

		.dialog-actions .action :global(button) {
			box-sizing: border-box;
			width: 100%;
			height: 48px;
			min-width: 0;
			padding: 0 12px;
			border-radius: 14px;
			font-size: 16px;
			line-height: 22px;
		}
	}
</style>
