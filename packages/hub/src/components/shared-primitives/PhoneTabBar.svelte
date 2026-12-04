<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	let { label = 'PhoneTabBar' }: { label?: string } = $props();
</script>

<hx-section data-harness-component="phone-tab-bar">
	<hx-h2>{label}</hx-h2>
</hx-section>
