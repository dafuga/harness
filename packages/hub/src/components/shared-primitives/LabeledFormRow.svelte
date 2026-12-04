<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	let { label = 'LabeledFormRow' }: { label?: string } = $props();
</script>

<hx-section data-harness-component="labeled-form-row">
	<hx-h2>{label}</hx-h2>
</hx-section>
