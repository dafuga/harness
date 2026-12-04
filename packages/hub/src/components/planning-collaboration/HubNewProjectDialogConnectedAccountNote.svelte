<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	let { label = 'HubNewProjectDialogConnectedAccountNote' }: { label?: string } = $props();
</script>

<hx-section data-harness-component="hub-new-project-dialog-connected-account-note">
	<hx-h2>{label}</hx-h2>
</hx-section>
