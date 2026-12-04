<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	let { label = 'HubWorkDialogShowDoneToggle' }: { label?: string } = $props();
</script>

<hx-section data-harness-component="hub-work-dialog-show-done-toggle">
	<hx-h2>{label}</hx-h2>
</hx-section>
