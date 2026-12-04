<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	let { label = 'HubNewProjectDialogProjectNameField' }: { label?: string } = $props();
</script>

<hx-section data-harness-component="hub-new-project-dialog-project-name-field">
	<hx-h2>{label}</hx-h2>
</hx-section>
