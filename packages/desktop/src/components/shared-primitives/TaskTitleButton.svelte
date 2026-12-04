<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	let { label = 'TaskTitleButton' }: { label?: string } = $props();
</script>

<hx-section data-harness-component="task-title-button">
	<hx-h2>{label}</hx-h2>
</hx-section>
