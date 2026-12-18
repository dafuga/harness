<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	import AppearanceSettings from '$reports/components/shared-primitives/AppearanceSettings.svelte';
	import HubFrame from '../shared-primitives/HubFrame.svelte';
	import LinkedComputers from '../accounts-access/LinkedComputers.svelte';
	import HubHomeNotifications from './HubHomeNotifications.svelte';

	const title = 'Settings';
</script>

<HubFrame section={title}>
	<hx-div class="hub-settings">
		<hx-h1>{title}</hx-h1>
		<hx-section class="hub-settings-group" aria-label="Appearance">
			<AppearanceSettings />
		</hx-section>
		<hx-section class="hub-settings-group" aria-label="Notifications and linked computers">
			<HubHomeNotifications />
			<LinkedComputers />
		</hx-section>
	</hx-div>
</HubFrame>

<style>
	.hub-settings {
		display: grid;
		gap: var(--hx-space-16);
		width: min(100%, 720px);
		margin: 0 auto;
		padding: var(--hx-space-24) var(--hx-space-16) var(--hx-space-40);
	}
	h1 {
		margin: 0;
	}
	.hub-settings-group {
		display: grid;
		gap: var(--hx-space-12);
	}
</style>
