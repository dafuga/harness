<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	let { label = 'UserAvatar' }: { label?: string } = $props();
</script>

<hx-section data-harness-component="user-avatar">
	<hx-h2>{label}</hx-h2>
</hx-section>
