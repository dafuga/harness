<!-- @harness-tier page -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_isrhlgvlb7 -->
<!-- @harness-view overview -->
<script lang="ts">
	import AppearanceSettings from '$reports/components/shared-primitives/AppearanceSettings.svelte';
	import HubFrame from '../../components/shared-primitives/HubFrame.svelte';
	const title = 'Settings';
</script>

<svelte:head>
	<title>{title}</title>
</svelte:head>

<HubFrame section={title}>
	<hx-div class="hub-settings">
		<hx-h1>{title}</hx-h1>
		<AppearanceSettings />
	</hx-div>
</HubFrame>

<style>
	/* The same single centred column as the app's Settings page. */
	.hub-settings {
		display: grid;
		gap: var(--hx-space-16);
		width: min(100%, 592px);
		margin: 0 auto;
		padding: var(--hx-space-24) var(--hx-space-16) var(--hx-space-40);
	}
	h1 {
		margin: 0;
	}
</style>
