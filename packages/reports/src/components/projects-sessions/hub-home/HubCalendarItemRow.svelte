<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<!-- @harness-uid u_s2ybdnq4kc -->
<script lang="ts">
	import type {
		HubCalendarArea,
		HubCalendarItem,
		HubScope
	} from '$reports/lib/projects-sessions/hub-home/hubCalendarModel.types';

	let {
		item,
		scope,
		onComplete
	}: {
		item: HubCalendarItem;
		scope: HubScope;
		onComplete?: (id: string) => Promise<void>;
	} = $props();

	const AREA_ICON: Record<HubCalendarArea, string> = {
		work: 'M4 8h16a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1zM9 8V6a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M3 13h18',
		personal: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 20a7.5 7.5 0 0 1 15 0'
	};
	const AREA_WORD: Record<HubCalendarArea, string> = { work: 'Work', personal: 'Personal' };
</script>

<hx-li class="hc-row">
	<hx-div class="hc-row-text">
		<hx-span class="hc-row-title">{item.title}</hx-span>
		<hx-span class="hc-row-meta">
			{#if scope === 'both'}
				<hx-span class="hc-tag hc-tag-{item.area}"
					><hx-svg viewBox="0 0 24 24" aria-hidden="true"
						><hx-svg-path d={AREA_ICON[item.area]} /></hx-svg
					>{AREA_WORD[item.area]}</hx-span
				>
			{/if}
			<hx-span class="hc-row-context">{item.context}</hx-span>
		</hx-span>
	</hx-div>
	<hx-span class="hc-chip {item.dueNow ? 'hc-chip-due' : ''}">{item.timeLabel}</hx-span>
	{#if onComplete}
		<hx-button
			class="hc-done"
			type="button"
			aria-label="Mark {item.title} done"
			onclick={() => onComplete(item.id)}>Done</hx-button
		>
	{/if}
</hx-li>
