<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import { hubNavForPathname, hubShellEnabled } from '../../utils/projects-sessions/hubShellRoutes';
	let {
		children,
		shell,
		pathname,
		enabled = hubShellEnabled
	}: {
		children: Snippet;
		shell?: Snippet;
		pathname: string;
		enabled?: boolean;
	} = $props();
	const framed = $derived(enabled && shell !== undefined && hubNavForPathname(pathname) !== null);
</script>

{#if framed}
	{@render shell()}
{:else}
	{@render children()}
{/if}
