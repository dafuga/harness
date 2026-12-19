<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<!-- @harness-uid u_tdyzwbeokc -->
<script lang="ts">
	import type { ComponentProps } from 'svelte';
	import AppShell from './AppShell.svelte';
	let props: ComponentProps<typeof AppShell> = $props();
</script>

<AppShell {...props} />
