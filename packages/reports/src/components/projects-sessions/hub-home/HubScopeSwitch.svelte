<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<!-- @harness-uid u_mtry4eusj7 -->
<script lang="ts">
	import type { ComponentProps } from 'svelte';
	import ScopeSwitch from './ScopeSwitch.svelte';
	let props: ComponentProps<typeof ScopeSwitch> = $props();
</script>

<ScopeSwitch {...props} />
