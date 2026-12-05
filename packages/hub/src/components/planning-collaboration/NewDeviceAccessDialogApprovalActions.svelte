<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_mc7ydojj3y -->
<script module lang="ts">
	export const example = { denyLabel: 'Deny', confirmLabel: 'Confirm with Touch ID' };
</script>

<script lang="ts">
	import DenyButton from '../shared-primitives/DenyButton.svelte';
	import TouchIDConfirmButton from '../shared-primitives/TouchIDConfirmButton.svelte';

	let {
		denyLabel,
		confirmLabel,
		method = 'touchId',
		busy = false,
		confirmDisabled = false,
		onDeny,
		onConfirm
	}: {
		denyLabel: string;
		confirmLabel: string;
		method?: 'touchId' | 'faceId';
		busy?: boolean;
		confirmDisabled?: boolean;
		onDeny?: (event: MouseEvent) => void;
		onConfirm?: (event: MouseEvent) => void;
	} = $props();
</script>

<hx-div
	class="approval-actions"
	role="group"
	data-harness-component="new-device-access-dialog-approval-actions"
>
	<hx-div class="deny-slot">
		<DenyButton label={denyLabel} disabled={busy} onclick={onDeny} />
	</hx-div>
	<hx-div class="confirm-slot">
		<TouchIDConfirmButton
			label={confirmLabel}
			{method}
			disabled={busy || confirmDisabled}
			onclick={onConfirm}
		/>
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
			gap: 10px;
			width: auto;
			margin: auto -16px 0;
			padding: 12px 16px var(--hx-space-24);
			border-top: 1px solid var(--hx-color-option-line);
		}

		.confirm-slot {
			order: -1;
			width: 100%;
		}

		.deny-slot {
			width: 100%;
		}

		.confirm-slot :global(.touch-id-confirm),
		.deny-slot :global(.deny-button) {
			box-sizing: border-box;
			width: 100%;
			height: 50px;
			min-height: 50px;
		}
	}
</style>
