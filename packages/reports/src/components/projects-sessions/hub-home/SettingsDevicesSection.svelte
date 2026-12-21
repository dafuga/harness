<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import { formatLinkedComputersSummary } from '$reports/lib/projects-sessions/hub-home/settingsView';
	import type { SignedInDeviceRow } from '$reports/lib/projects-sessions/hub-home/SettingsFactory';
	import ListGroup from './ListGroup.svelte';
	import ListRow from './ListRow.svelte';

	let {
		devices,
		linkedComputers,
		onRemoveDevice,
		onConnectDevice,
		onOpenComputers
	}: {
		devices?: readonly SignedInDeviceRow[] | null;
		linkedComputers?: { total: number; online: number } | null;
		onRemoveDevice?: (id: string) => void;
		onConnectDevice?: () => void;
		onOpenComputers?: () => void;
	} = $props();

	const computerSummary = $derived(formatLinkedComputersSummary(linkedComputers));
</script>

<ListGroup title="Signed-in devices">
	{#if devices === undefined || devices === null}
		<ListRow title="Unavailable" quietLine="Signed-in devices could not be loaded." />
	{:else if devices.length === 0}
		<ListRow title="No signed-in devices" quietLine="Sign in on another device to see it here." />
	{:else}
		{#each devices as device (device.id)}
			<ListRow title={device.name} quietLine={device.lastSeenAt ?? ''} dotColor="ok">
				{#snippet actions()}
					{#if device.current}
						<hx-span class="settings-pill">This device</hx-span>
					{:else if onRemoveDevice}
						<hx-button
							type="button"
							class="settings-action"
							aria-label={`Remove ${device.name}`}
							onclick={() => onRemoveDevice(device.id)}>Remove</hx-button
						>
					{/if}
				{/snippet}
			</ListRow>
		{/each}
	{/if}
	{#if onConnectDevice}
		<hx-div class="settings-foot">
			<hx-button type="button" class="settings-action" onclick={onConnectDevice}
				>Connect a device</hx-button
			>
		</hx-div>
	{/if}
</ListGroup>
<ListGroup title="Your computers">
	{#if computerSummary}
		<ListRow
			title={computerSummary.title}
			quietLine={computerSummary.subtitle}
			open={onOpenComputers}
		>
			{#snippet actions()}
				{#if onOpenComputers}
					<hx-span class="settings-chevron" aria-hidden="true">›</hx-span>
				{/if}
			{/snippet}
		</ListRow>
	{:else}
		<ListRow title="Unavailable" quietLine="Computer status could not be loaded." />
	{/if}
</ListGroup>
