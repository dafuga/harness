<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_3u5oqikjhu -->
<script lang="ts">
	import { getContext } from 'svelte';
	import { hubHomeSource } from '../projects-sessions/hubHomeSource.svelte';
	import { resolve } from '$app/paths';
	import { forgetHubPush } from '../../lib/networking-security/hubPush';
	import { browserContext } from '../../utils/development-tooling/browserContext';
	import type { AccountDeviceInventory } from '../../models/accounts-access/HubAuth.types';

	let { projectId }: { projectId?: string } = $props();
	const settings = getContext<boolean>('hub-settings-account-panel');
	const source = settings ? hubHomeSource() : undefined;
	const { api, session } = browserContext();

	function signOut() {
		// Notifications never hold up signing out.
		void forgetHubPush(api)
			.catch(() => {})
			.then(() => session.signOut());
	}
</script>

<!-- Leaving the workspace is a document navigation: its history entries are its own. -->
{#if session.actor}
	<hx-span class="account-name">{session.actor.name}</hx-span>
	{#if source?.home?.granted}<hx-span>Owner</hx-span>{/if}
	<hx-span class="account-email">{session.actor.email}</hx-span>
	{#if settings}
		{#await api.get<AccountDeviceInventory>('/api/account/devices') then inventory}
			{#if Array.isArray(inventory?.devices)}
				{@const count = inventory.devices.length}
				<hx-span class="account-devices"
					>{count} signed-in {count === 1 ? 'device' : 'devices'}</hx-span
				>
			{:else}
				<hx-span class="account-devices">Device count unavailable</hx-span>
			{/if}
		{:catch}
			<hx-span class="account-devices">Device count unavailable</hx-span>
		{/await}
	{/if}
	<hx-a href={resolve('/projects')} data-sveltekit-reload>Projects</hx-a>
	<hx-a href={resolve('/devices')}>Devices</hx-a>
	<!-- A project's bar has no room for it on a phone; Settings stays one step away. -->
	{#if !projectId}<hx-a href={resolve('/settings')}>Settings</hx-a>{/if}
	<hx-a href={resolve('/about') + '#download'}>Download</hx-a>{#if projectId}<hx-a
			href={resolve('/projects/[projectId]/members', { projectId })}
			data-sveltekit-reload>Members</hx-a
		><hx-a
			href={resolve('/projects/[projectId]/designs/[[canvas]]', { projectId })}
			data-sveltekit-reload>Designs</hx-a
		>{/if}<hx-button type="button" disabled={session.busy} onclick={signOut}>Sign out</hx-button
	>{/if}
