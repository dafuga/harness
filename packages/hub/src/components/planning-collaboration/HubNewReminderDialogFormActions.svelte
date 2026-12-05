<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_62vaqwn7r6 -->
<script module lang="ts">
	export const example = { cancelLabel: 'Cancel', addLabel: 'Add reminder' };
</script>

<script lang="ts">
	import CancelButton from '../shared-primitives/CancelButton.svelte';
	import AddReminderButton from '../shared-primitives/AddReminderButton.svelte';

	let {
		cancelLabel,
		addLabel
	}: {
		cancelLabel: string;
		addLabel: string;
	} = $props();
</script>

<hx-div class="form-actions" data-harness-component="hub-new-reminder-dialog-form-actions">
	<CancelButton label={cancelLabel} />
	<AddReminderButton label={addLabel} />
</hx-div>

<style>
	.form-actions {
		box-sizing: border-box;
		display: flex;
		justify-content: flex-end;
		align-items: center;
		gap: 8px;
		width: 100%;
	}

	.form-actions > :global([data-harness-component='cancel-button']) {
		line-height: normal;
	}

	.form-actions > :global(button.add-reminder-button) {
		line-height: normal;
	}

	@media (max-width: 600px) {
		.form-actions {
			flex-direction: column;
			align-items: stretch;
			gap: 10px;
			padding: 0 20px;
		}

		.form-actions > :global([data-harness-component='cancel-button']),
		.form-actions > :global(button.add-reminder-button) {
			width: 100%;
			height: 52px;
			font-size: 16px;
			line-height: 22px;
		}
	}
</style>
