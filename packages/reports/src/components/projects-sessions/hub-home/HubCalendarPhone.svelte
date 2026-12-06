<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<!-- @harness-uid u_t8dgqw3nab -->
<!-- @harness-uid u_5s7bhdle6c -->
<script lang="ts">
	import type {
		HubCalendarWeekModel,
		HubScope
	} from '$reports/lib/projects-sessions/hub-home/hubCalendarModel.types';
	import HubCalendarItemRow from './HubCalendarItemRow.svelte';

	let {
		title,
		week,
		scope,
		onPick,
		onShift,
		onNewReminder,
		onComplete
	}: {
		/** The visible month, such as "December 2026". */
		title: string;
		week: HubCalendarWeekModel;
		scope: HubScope;
		onPick: (iso: string) => void;
		/** Moves the selected day by whole weeks. */
		onShift: (weeks: number) => void;
		onNewReminder: () => void;
		onComplete?: (id: string) => Promise<void>;
	} = $props();
</script>

<hx-div class="hc-phone">
	<hx-div class="hc-head">
		<hx-h2 class="hc-title">{title}</hx-h2>
		<hx-div class="hc-head-actions">
			<hx-button
				class="hc-icon"
				type="button"
				aria-label="Previous week"
				onclick={() => onShift(-1)}
			>
				‹
			</hx-button>
			<hx-button class="hc-icon" type="button" aria-label="Next week" onclick={() => onShift(1)}>
				›
			</hx-button>
		</hx-div>
	</hx-div>
	<hx-section class="hc-card hc-week-card">
		<hx-div class="hc-week">
			{#each week.days as day (day.iso)}
				<hx-button
					class="hc-wd {day.isToday ? 'hc-today' : ''}"
					type="button"
					aria-pressed={day.isSelected}
					aria-label="{day.weekday} {day.dayNumber}, {day.count} items"
					onclick={() => onPick(day.iso)}
				>
					<hx-small>{day.weekday}</hx-small>
					<hx-span class="hc-num">{day.dayNumber}</hx-span>
					<hx-span
						class="hc-dot {day.count > 0 ? 'hc-dot-on' : ''} {day.hasDueNow ? 'hc-dot-due' : ''}"
					></hx-span>
				</hx-button>
			{/each}
		</hx-div>
	</hx-section>
	<hx-section class="hc-card">
		<hx-div class="hc-card-head">
			<hx-h3>{week.selectedHeading}</hx-h3>
			<hx-button class="hc-link" type="button" onclick={onNewReminder}>New reminder</hx-button>
		</hx-div>
		<hx-ul class="hc-rows">
			{#each week.selectedDayItems as item (item.id)}
				<HubCalendarItemRow {item} {scope} {onComplete} />
			{:else}
				<hx-li class="hc-empty">Nothing on this day.</hx-li>
			{/each}
		</hx-ul>
	</hx-section>
</hx-div>
