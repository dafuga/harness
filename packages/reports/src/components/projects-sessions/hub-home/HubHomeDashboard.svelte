<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<!-- @harness-uid u_s7eakxcass -->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import { scopedCount } from '$reports/lib/projects-sessions/hub-home/hubScope';
	import type { HubScope } from '$reports/lib/projects-sessions/hub-home/hubScope.types';
	import type { HubDashboardTile } from './hubPagesShell.types';

	let {
		scope,
		tiles,
		computers,
		quota
	}: {
		scope: HubScope;
		tiles: HubDashboardTile[];
		computers?: Snippet;
		quota?: Snippet;
	} = $props();
</script>

<hx-div class="hs-dashboard" data-scope={scope}>
	<hx-ul class="hs-tiles" aria-label="Summary">
		{#each tiles as tile (tile.id)}
			<hx-li class="hs-tile" data-tile={tile.id}>
				<hx-span class="hs-tile-label">{tile.label}</hx-span>
				<hx-span
					class="hs-tile-count"
					data-active={scopedCount(tile, scope) > 0 ? 'true' : undefined}
					>{scopedCount(tile, scope)}</hx-span
				>
			</hx-li>
		{/each}
	</hx-ul>
	<hx-section class="hs-dashboard-section" aria-label="Computers">
		{@render computers?.()}
	</hx-section>
	<hx-section class="hs-dashboard-section" aria-label="Quota">
		{@render quota?.()}
	</hx-section>
</hx-div>
