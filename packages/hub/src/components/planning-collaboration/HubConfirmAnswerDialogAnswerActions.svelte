<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = { cancelLabel: 'Cancel', confirmLabel: 'Confirm answer' };
</script>

<script lang="ts">
	import CancelButton from '../shared-primitives/CancelButton.svelte';
	import ConfirmAnswerButton from '../shared-primitives/ConfirmAnswerButton.svelte';

	let { cancelLabel, confirmLabel }: { cancelLabel: string; confirmLabel: string } = $props();
</script>

<hx-section
	class="answer-actions"
	data-harness-component="hub-confirm-answer-dialog-answer-actions"
>
	<CancelButton label={cancelLabel} />
	<ConfirmAnswerButton label={confirmLabel} />
</hx-section>

<style>
	.answer-actions {
		box-sizing: border-box;
		display: flex;
		flex-direction: row;
		justify-content: flex-end;
		align-items: center;
		gap: 10px;
		width: 478px;
		max-width: 100%;
		margin: 0;
		padding: 14px 24px 14px 24px;
		border-top: 1px solid var(--hx-color-surface-card-line);
		border-radius: 10px;
		background: var(--hx-color-surface);
	}

	/* The composed buttons draw their own box; this part sizes and tones them to the design. */
	.answer-actions :global([data-harness-component='cancel-button']) {
		box-sizing: border-box;
		width: 77px;
		height: 34px;
		min-width: 0;
		min-height: 0;
		margin: 0;
		padding: 8px 16px 8px 16px;
		border: 1px solid var(--hx-color-surface-card-line);
		border-radius: 7px;
		background: var(--hx-color-surface-card);
		color: var(--hx-color-text-dialog);
		font-size: 13px;
		font-weight: 600;
		letter-spacing: normal;
		line-height: 15.6px;
		white-space: nowrap;
	}

	@media (max-width: 600px) {
		.answer-actions {
			flex-direction: column-reverse;
			align-items: stretch;
			gap: 10px;
			width: 100%;
			padding: 0 16px;
			border-top: 0;
			border-radius: 0;
			background: transparent;
		}

		.answer-actions :global([data-harness-component='cancel-button']),
		.answer-actions :global([data-harness-component='confirm-answer-button']) {
			box-sizing: border-box;
			width: 100%;
			height: 48px;
			min-height: 48px;
			margin: 0;
			padding: 0 16px;
			border-radius: 10px;
			font-size: 16px;
			font-weight: 600;
			letter-spacing: normal;
			line-height: normal;
			white-space: nowrap;
		}

		.answer-actions :global([data-harness-component='cancel-button']) {
			border: 1px solid var(--hx-color-surface-card-line);
			background: var(--hx-color-surface-card);
			color: var(--hx-color-text-dialog);
		}

		.answer-actions :global([data-harness-component='confirm-answer-button']) {
			border: 1px solid var(--hx-color-primary);
			background: var(--hx-color-primary);
			color: var(--hx-color-on-accent);
		}
	}
</style>
