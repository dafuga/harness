<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	import NewDeviceAccessDialog, {
		example
	} from '../../src/components/accounts-access/NewDeviceAccessDialog.svelte';

	let open = $state(false);
	let busy = $state(false);
	let error = $state('');
	let result = $state('');

	/** @param {string} outcome */
	function finish(outcome) {
		result = outcome;
		open = false;
		error = '';
	}

	/** @param {string} code */
	function confirm(code) {
		if (code === '000123') {
			busy = true;
			result = 'Waiting for simulated confirmation';
		} else {
			error = 'The code did not match. Try again.';
		}
	}
</script>

<!-- Test-only controls: a fixed region over the real Home page, transparent while the modal is open. -->
<hx-div class="device-access-controls" class:is-under-modal={open} data-device-access-controls>
	<hx-button type="button" onclick={() => (open = true)}>Review new device</hx-button>
	<hx-p role="status">{result}</hx-p>
</hx-div>

<svelte:window
	onmessage={(event) => {
		if (!busy || event.source !== window || event.data !== 'confirm-device-fixture') return;
		busy = false;
		finish('Simulated approval');
	}}
/>

<NewDeviceAccessDialog
	{...example}
	{open}
	{busy}
	{error}
	onConfirm={confirm}
	onDeny={() => finish('Simulated denial')}
	onDismiss={() => {
		busy = false;
		finish('Dismissed');
	}}
/>

<style>
	.device-access-controls {
		position: fixed;
		z-index: 2147483000;
		top: 0;
		left: 0;
		display: flex;
		align-items: center;
		gap: var(--hx-space-12);
		padding: var(--hx-space-10);
		font-family: var(--hx-font-family-body);
	}

	.device-access-controls.is-under-modal {
		opacity: 0;
		pointer-events: none;
	}

	:global(.device-dialog)::after {
		content: 'MOCK';
		position: absolute;
		inset: var(--hx-space-10) var(--hx-space-12) auto auto;
		font: 700 10px var(--hx-font-family-body);
		color: var(--hx-color-text-muted);
	}
</style>
