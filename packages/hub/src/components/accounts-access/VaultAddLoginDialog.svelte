<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_yeb3uxxhzn -->
<script module lang="ts">
	import { example as requestExample } from './VaultAddLoginRequest.svelte';

	export const example = { open: false, request: requestExample };
</script>

<script lang="ts">
	import DialogFrame from '../shared-primitives/DialogFrame.svelte';
	import PageHeaderActions from '../shared-primitives/PageHeaderActions.svelte';
	import VaultAddLoginRequest from './VaultAddLoginRequest.svelte';
	import VaultAddLoginActions from './VaultAddLoginActions.svelte';
	import type { VaultAddLoginDialogProps } from './VaultAddLoginDialog.types';

	let { open, request, busy, onClose, onReview, onAdd, onDeny }: VaultAddLoginDialogProps =
		$props();
	let dialog = $state<HTMLDialogElement>();

	$effect(() => {
		if (open && dialog && !dialog.open) dialog.showModal();
	});

	/** The shared header draws Close without a handler, so its click is taken here with the backdrop's. */
	function closeFrom(event: MouseEvent) {
		const target = event.target as Element;
		if (target === dialog || target.closest('.vault-add-login-close')) onClose?.();
	}

	function cancel(event: Event) {
		event.preventDefault();
		onClose?.();
	}
</script>

{#snippet close()}
	<PageHeaderActions variant="vault-add-login" label="Close" />
{/snippet}

{#if open}
	<hx-dialog
		bind:this={dialog}
		class="vault-add-login-dialog"
		aria-label="Add login"
		data-harness-component="vault-add-login-dialog"
		oncancel={cancel}
		onclick={closeFrom}
	>
		<DialogFrame title="Add login" variant="vaultAddLoginDialog" actions={close}>
			<hx-div class="vault-add-login-body">
				<VaultAddLoginRequest {...request} />
				<hx-div class="vault-add-login-foot">
					<VaultAddLoginActions {busy} {onReview} {onAdd} {onDeny} />
				</hx-div>
			</hx-div>
		</DialogFrame>
	</hx-dialog>
{/if}

<style>
	.vault-add-login-dialog {
		box-sizing: border-box;
		width: min(640px, 100vw);
		max-width: none;
		height: 100dvh;
		max-height: none;
		margin: 0 0 0 auto;
		padding: 0;
		border: 0;
		background: var(--hx-color-surface);
		box-shadow: var(--hx-shadow-dialog);
		overflow: hidden;
	}
	.vault-add-login-dialog::backdrop {
		background: color-mix(in srgb, var(--hx-color-background) 65%, transparent);
	}
	.vault-add-login-dialog :global(.dialog-frame) {
		width: 100%;
		height: 100%;
		min-height: 0;
	}
	.vault-add-login-body {
		display: flex;
		flex-direction: column;
		gap: var(--hx-space-24);
		box-sizing: border-box;
		min-height: 100%;
		padding: var(--hx-space-28);
	}

	@media (max-width: 600px) {
		.vault-add-login-dialog {
			width: 100%;
			margin: 0;
		}
		.vault-add-login-body {
			gap: var(--hx-space-16);
			padding: var(--hx-space-16);
		}
		.vault-add-login-foot {
			margin-top: auto;
		}
	}
</style>
