<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<!-- @harness-uid u_wfblmrkmmx -->
<script lang="ts">
	import { HUB_AREA_ICON, showAreaTag } from '$reports/lib/projects-sessions/hub-home/hubScope';
	import type { HubArea, HubScope } from '$reports/lib/projects-sessions/hub-home/hubScope.types';

	let { area, scope }: { area: HubArea; scope: HubScope } = $props();
	const word = $derived(area === 'work' ? 'Work' : 'Personal');
</script>

{#if showAreaTag(scope)}
	<hx-span class="hs-area-tag" data-area={area}>
		<hx-svg class="hs-area-icon" viewBox="0 0 24 24" aria-hidden="true">
			<hx-svg-path d={HUB_AREA_ICON[area]} />
		</hx-svg>
		<hx-span>{word}</hx-span>
	</hx-span>
{/if}
