<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	import NewDeviceAccessDialog, {
		example
	} from '../../src/components/accounts-access/NewDeviceAccessDialog.svelte';
	import Sidebar, {
		example as sidebar
	} from '../../src/components/shared-primitives/Sidebar.svelte';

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

<hx-div class="fixture-screen">
	<Sidebar {...sidebar}>
		<hx-main class="fixture-main">
			<hx-h1>Harness Hub</hx-h1>
			<hx-p><hx-strong>MOCK</hx-strong></hx-p>
			<hx-button type="button" onclick={() => (open = true)}>Review new device</hx-button>
			<hx-p role="status">{result}</hx-p>
		</hx-main>
	</Sidebar>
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
	.fixture-screen {
		display: flex;
		min-height: 100dvh;
		background: var(--hx-color-background);
		color: var(--hx-color-text);
		font-family: var(--hx-font-family-body);
	}

	:global(.device-dialog)::after {
		content: 'MOCK';
		position: absolute;
		inset: var(--hx-space-10) var(--hx-space-12) auto auto;
		font: 700 10px var(--hx-font-family-body);
		color: var(--hx-color-text-muted);
	}

	.fixture-main {
		padding: var(--hx-space-24);
	}

	@media (max-width: 600px) {
		.fixture-screen {
			display: block;
		}
	}
</style>
