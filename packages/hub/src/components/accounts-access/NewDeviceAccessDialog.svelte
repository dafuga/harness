<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_qetbho7ler -->
<script module lang="ts">
	import { example as requestDetails } from '../planning-collaboration/NewDeviceAccessDialogRequestDetails.svelte';
	import { example as codeEntry } from '../planning-collaboration/NewDeviceAccessDialogApprovalCodeEntry.svelte';
	import { example as actions } from '../planning-collaboration/NewDeviceAccessDialogApprovalActions.svelte';

	export const example = {
		title: 'Give this new device access?',
		open: true,
		rows: requestDetails.rows,
		label: codeEntry.label,
		fieldName: codeEntry.fieldName,
		helper: codeEntry.helper,
		denyLabel: actions.denyLabel
	};
</script>

<script lang="ts">
	import DialogFrame from '../shared-primitives/DialogFrame.svelte';
	import HtmlForm from '$shared/shared-primitives/atoms/HtmlForm.svelte';
	import NewDeviceAccessDialogRequestDetails from '../planning-collaboration/NewDeviceAccessDialogRequestDetails.svelte';
	import NewDeviceAccessDialogApprovalCodeEntry from '../planning-collaboration/NewDeviceAccessDialogApprovalCodeEntry.svelte';
	import NewDeviceAccessDialogApprovalActions from '../planning-collaboration/NewDeviceAccessDialogApprovalActions.svelte';

	let {
		title,
		rows,
		label,
		fieldName,
		helper,
		denyLabel,
		open,
		method,
		busy = false,
		error = '',
		onConfirm,
		onDeny,
		onDismiss
	}: {
		title: string;
		rows: { label: string; value: string }[];
		label: string;
		fieldName: string;
		helper: string;
		denyLabel: string;
		open: boolean;
		method?: 'touchId' | 'faceId';
		busy?: boolean;
		error?: string;
		onConfirm?: (code: string) => void;
		onDeny?: () => void;
		onDismiss?: () => void;
	} = $props();

	const titleId = 'new-device-access-title';
	// Read once on the client; the server render has no window and uses Touch ID.
	const phone = typeof window !== 'undefined' && window.matchMedia('(max-width: 600px)').matches;
	let code = $state('');
	let dialogEl: HTMLDialogElement | undefined = $state();
	const resolvedMethod = $derived(method ?? (phone ? 'faceId' : 'touchId'));
	const confirmLabel = $derived(
		`Confirm with ${resolvedMethod === 'faceId' ? 'Face ID' : 'Touch ID'}`
	);
	const complete = $derived(/^\d{6}$/.test(code));

	// Open as a modal. On close, clear the code and return focus to whatever opened the dialog.
	$effect(() => {
		const dialog = dialogEl;
		if (!open || !dialog) return;
		const opener = document.activeElement;
		dialog.showModal();
		return () => {
			dialog.close();
			code = '';
			if (opener instanceof HTMLElement) opener.focus();
		};
	});

	function submit(event?: SubmitEvent) {
		event?.preventDefault();
		if (complete && !busy) onConfirm?.(code);
	}

	function cancel(event: Event) {
		event.preventDefault();
		onDismiss?.();
	}
</script>

{#if open}
	<hx-dialog bind:this={dialogEl} class="device-dialog" aria-labelledby={titleId} oncancel={cancel}>
		<DialogFrame title="" variant="newDeviceAccessDialog">
			<HtmlForm class="device-body" aria-busy={busy ? 'true' : 'false'} onsubmit={submit}>
				<hx-div class="device-head">
					<hx-div class="grab" aria-hidden="true"></hx-div>
					<hx-h2 id={titleId} class="device-title">{title}</hx-h2>
				</hx-div>
				<NewDeviceAccessDialogRequestDetails {rows} />
				<NewDeviceAccessDialogApprovalCodeEntry
					{label}
					{fieldName}
					{helper}
					value={code}
					disabled={busy}
					oninput={(value) => (code = value)}
				/>
				{#if error}<hx-p class="device-error" role="alert">{error}</hx-p>{/if}
				<NewDeviceAccessDialogApprovalActions
					{denyLabel}
					{confirmLabel}
					method={resolvedMethod}
					{busy}
					confirmDisabled={!complete}
					onDeny={() => onDeny?.()}
					onConfirm={() => submit()}
				/>
			</HtmlForm>
		</DialogFrame>
	</hx-dialog>
{/if}

<style>
	.device-dialog {
		max-width: calc(100% - 32px);
		margin: auto;
		padding: 0;
		border: 0;
		background: transparent;
	}
	.device-dialog::backdrop {
		background: color-mix(in srgb, var(--hx-color-text) 40%, transparent);
	}
	.device-dialog :global(.dialog-frame) {
		height: auto;
		min-height: 443px;
	}
	.device-dialog :global(.dialog-frame-body) {
		flex: 1 1 auto;
		display: flex;
		flex-direction: column;
	}
	/* The form is rendered by the HtmlForm atom, so its class is matched from this scope. */
	.device-dialog :global(.device-body) {
		flex: 1 1 auto;
		display: flex;
		flex-direction: column;
		gap: 19px;
		margin: 0;
	}
	.device-dialog :global(.device-body .approval-actions) {
		margin-top: auto;
	}
	.device-head {
		display: contents;
	}
	.grab {
		display: none;
	}
	.device-title {
		margin: 0;
		font-size: var(--hx-type-size-lg, 18px);
		font-weight: 600;
		color: var(--hx-color-text);
	}
	.device-error {
		margin: 0;
		font-size: var(--hx-type-size-sm);
		color: var(--hx-color-error-ink);
	}

	@media (max-width: 600px) {
		.device-dialog {
			width: 100%;
			max-width: 100%;
			max-height: 100%;
			height: 100%;
			margin: 0;
			overflow: auto;
		}
		.device-dialog :global(.dialog-frame) {
			min-height: 100%;
			padding: 0;
		}
		.device-dialog :global(.device-body) {
			padding: 0 16px;
		}
		.device-head {
			display: block;
			margin: 0 -16px -3px;
			padding: 11px 16px 0;
			border-bottom: 1px solid var(--hx-color-option-line);
		}
		.grab {
			display: block;
			width: 40px;
			height: 5px;
			margin: 0 auto;
			border-radius: var(--hx-radius-pill);
			background: var(--hx-color-border-strong);
		}
		.device-title {
			margin: 17px 0 0;
			padding-bottom: 14px;
		}
	}
</style>
