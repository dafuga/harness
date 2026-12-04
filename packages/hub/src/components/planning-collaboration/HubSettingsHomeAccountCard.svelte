<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	let { label = 'HubSettingsHomeAccountCard' }: { label?: string } = $props();
</script>

<hx-section data-harness-component="hub-settings-home-account-card">
	<hx-h2>{label}</hx-h2>
</hx-section>
