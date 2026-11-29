<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<!-- @harness-uid u_4iwlcfbcjg -->
<script lang="ts">
	import {
		deviceSignInHref,
		deviceSignInLabels
	} from '../../../../../../src/utils/projects-sessions/trackerDeviceSignIn';
	import type { WaitingDeviceSignIn } from './homeLoginRequests';
	import { homeDeviceLogin } from './hubHomeDeviceLoginContext';

	let { request, primary = false }: { request: WaitingDeviceSignIn; primary?: boolean } = $props();
	const opener = homeDeviceLogin()?.open;
	let failed = $state(false);
	const href = $derived(deviceSignInHref(request));
	const label = $derived(primary ? 'Approve login' : 'Log in');
	const name = $derived(label + ' to ' + deviceSignInLabels[request.provider]);
	const classes = $derived(primary ? 'po-action hh-primary approval' : 'approval');

	function unexpired() {
		return Date.now() < Date.parse(request.expiresAt);
	}

	async function open() {
		if (opener && unexpired()) failed = !(await opener(href).catch(() => false));
	}
</script>

{#if opener}
	<hx-button type="button" class={classes} aria-label={name} onclick={open}>{label}</hx-button>
	{#if failed}<hx-span role="status">Could not open the approval page.</hx-span>{/if}
{:else}
	<hx-a
		class={classes}
		{href}
		aria-label={name}
		target="_blank"
		rel="noopener noreferrer"
		onclick={(event: MouseEvent) => {
			if (!unexpired()) event.preventDefault();
		}}
	>
		{label}
	</hx-a>
{/if}

<style>
	.approval {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		min-height: 44px;
		flex: none;
		cursor: pointer;
		padding-inline: var(--hx-space-8);
		border-radius: var(--hx-radius-small);
		font: inherit;
		text-decoration: none;
	}
	.approval:not(.hh-primary) {
		color: var(--hx-color-text);
		border: var(--hx-border-thin) solid var(--hx-color-border);
		background: transparent;
	}
	.approval:active {
		transform: translateY(1px);
	}
</style>
