<!-- @harness-tier molecule -->
<!-- @harness-uid u_hfjbd7lkr5 -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	import {
		hubIcons,
		hubSidebarIconOrder,
		type HubIconName
	} from '$reports/utils/shared-primitives/hubIcons';

	let { index, name }: { index?: number; name?: HubIconName } = $props();

	const resolvedName = $derived<HubIconName>(
		name ?? hubSidebarIconOrder[index !== undefined && index >= 0 && index < 7 ? index : 7]
	);
	const icon = $derived(hubIcons[resolvedName]);
</script>

<!-- Nav icons come from the single canonical hubIcons set (0-6 in order, 7 for Settings). -->
<hx-svg class="sidebar-icon" data-icon={resolvedName} viewBox={icon.viewBox} aria-hidden="true">
	{#each icon.shapes as shape, shapeIndex (shapeIndex)}
		{#if shape.tag === 'path'}
			<hx-svg-path d={shape.d} />
		{:else if shape.tag === 'rect'}
			<hx-svg-rect
				x={shape.x}
				y={shape.y}
				width={shape.width}
				height={shape.height}
				rx={shape.rx}
			/>
		{:else}
			<hx-svg-circle class={shape.className} cx={shape.cx} cy={shape.cy} r={shape.r} />
		{/if}
	{/each}
</hx-svg>
