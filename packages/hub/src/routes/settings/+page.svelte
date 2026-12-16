<!-- @harness-tier page -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_isrhlgvlb7 -->
<!-- @harness-view overview -->
<script lang="ts">
	import AppearanceSettings from '$reports/components/shared-primitives/AppearanceSettings.svelte';
	import HubFrame from '../../components/shared-primitives/HubFrame.svelte';
	import LinkedComputers from '../../components/accounts-access/LinkedComputers.svelte';
	import HubHomeNotifications from '../../components/projects-sessions/HubHomeNotifications.svelte';
	const title = 'Settings';
</script>

<svelte:head>
	<title>{title}</title>
</svelte:head>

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
	/* Grouped settings in a form-width column, 24 px below the title. */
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
