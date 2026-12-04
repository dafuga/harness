<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	let { label = 'TopicAndAgePair' }: { label?: string } = $props();
</script>

<hx-section data-harness-component="topic-and-age-pair">
	<hx-h2>{label}</hx-h2>
</hx-section>
