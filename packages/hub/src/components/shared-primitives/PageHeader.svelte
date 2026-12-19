<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_ohew4cr5ip -->
<script lang="ts">
	import PageHeader from '$reports/components/projects-sessions/hub-home/PageHeader.svelte';
	import type { ComponentProps } from 'svelte';
	let { search = $bindable(''), ...rest }: ComponentProps<typeof PageHeader> = $props();
</script>

<PageHeader bind:search {...rest} />
