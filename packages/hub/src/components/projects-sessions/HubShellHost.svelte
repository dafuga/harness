<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	import { hubNavForPathname } from '../../utils/projects-sessions/hubShellRoutes';
	import type { HubShellHostProps } from './HubShellHost.types';
	let { children, shell, pathname }: HubShellHostProps = $props();
	const framed = $derived(shell !== undefined && hubNavForPathname(pathname) !== null);
</script>

{#if framed && shell}
	{@render shell()}
{:else}
	{@render children()}
{/if}
