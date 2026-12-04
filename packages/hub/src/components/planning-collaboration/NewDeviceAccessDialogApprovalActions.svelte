<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = { denyLabel: 'Deny', confirmLabel: 'Confirm with Touch ID' };
</script>

<script lang="ts">
	import DenyButton from '../shared-primitives/DenyButton.svelte';
	import TouchIDConfirmButton from '../shared-primitives/TouchIDConfirmButton.svelte';

	let {
		denyLabel,
		confirmLabel,
		onConfirm
	}: {
		denyLabel: string;
		confirmLabel: string;
		onConfirm?: (event: MouseEvent) => void;
	} = $props();
</script>

<hx-div
	class="approval-actions"
	role="group"
	data-harness-component="new-device-access-dialog-approval-actions"
>
	<hx-div class="deny-slot">
		<DenyButton label={denyLabel} />
	</hx-div>
	<hx-div class="confirm-slot">
		<TouchIDConfirmButton label={confirmLabel} onclick={onConfirm} />
	</hx-div>
</hx-div>

<style>
	.approval-actions {
		box-sizing: border-box;
		display: flex;
		align-items: center;
		justify-content: flex-end;
		gap: 7px;
		width: 100%;
		min-height: 40px;
	}

	.deny-slot,
	.confirm-slot {
		display: flex;
	}

	@media (max-width: 600px) {
		.approval-actions {
			flex-direction: column;
			align-items: stretch;
			justify-content: flex-start;
			gap: 0;
			padding: 0 16px 16px;
		}

		.deny-slot {
			width: 100%;
		}

		.deny-slot :global(.deny-button) {
			box-sizing: border-box;
			width: 100%;
			height: 50px;
			min-height: 50px;
		}

		.confirm-slot {
			display: none;
		}
	}
</style>
