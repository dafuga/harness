<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_bn5dkeye42 -->
<script lang="ts">
	import StateBox from '../../../../reports/src/components/projects-sessions/hub-home/StateBox.svelte';
	import { scheduleMonth } from '../../lib/factories/schedulesView';
	import type { SchedulesModel } from '../../lib/factories/SchedulesFactory.calendar.types';
	import type { Snippet } from 'svelte';
	import EmptyMessage from '$reports/components/projects-sessions/hub-home/EmptyMessage.svelte';
	let {
		model,
		onDayPicked,
		onMonthChanged,
		notice,
		children,
		empty
	}: {
		model: SchedulesModel;
		onDayPicked: (day: string) => void;
		onMonthChanged: (day: string) => void;
		children?: Snippet;
		/** Said instead of the month when nothing is scheduled at all. */
		empty?: string;
		/** The loading or could-not-load look. */
		notice?: { loading?: boolean; error?: string; retry?: () => void };
	} = $props();
</script>

{#if notice?.loading || notice?.error || empty}
	<hx-div class="state" data-part="ScheduleCalendar" data-harness-component="schedule-calendar">
		<StateBox {notice} {empty} />
	</hx-div>
{:else}
	<hx-div class="head">
		<hx-h2 class="sp">{model.heading}</hx-h2>
		<hx-button
			type="button"
			class="btn sm"
			aria-label="Previous month"
			onclick={() => onMonthChanged(scheduleMonth(model.selected, -1))}>‹</hx-button
		>
		<hx-button type="button" class="btn sm" onclick={() => onMonthChanged(model.today)}
			>Today</hx-button
		>
		<hx-button
			type="button"
			class="btn sm"
			aria-label="Next month"
			onclick={() => onMonthChanged(scheduleMonth(model.selected, 1))}>›</hx-button
		>
	</hx-div>
	<hx-div class="cal" data-part="ScheduleCalendar" data-harness-component="schedule-calendar">
		{#each ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as day (day)}<hx-span>{day}</hx-span
			>{/each}
		{#each model.cells as cell (cell.iso)}
			<hx-button
				type="button"
				class={[
					cell.inMonth ? '' : 'out',
					cell.isToday ? 'today' : '',
					cell.isSelected ? 'on' : ''
				].join(' ')}
				aria-pressed={cell.isSelected}
				aria-current={cell.isToday ? 'date' : undefined}
				aria-label={cell.iso + ', ' + cell.items.length + ' scheduled'}
				onclick={() => onDayPicked(cell.iso)}
			>
				<hx-span class="day">{cell.day}</hx-span>
				{#each cell.items.slice(0, 2) as item (item.key)}
					<hx-span
						class={item.area === 'personal' ? 'event p' : 'event'}
						data-kind={item.job ? 'job' : 'reminder'}
						data-paused={item.job?.paused ? 'true' : undefined}
						title={item.job?.paused ? item.title + ' (Paused)' : item.title}>{item.title}</hx-span
					>
				{/each}
				{#if cell.items.length > 2}
					<hx-span class="event" data-overflow="true">+{cell.items.length - 2} more</hx-span>
				{/if}
			</hx-button>
		{/each}
	</hx-div>
	{#if !model.cells.some((cell) => cell.items.length)}<EmptyMessage text="Nothing scheduled" />{/if}
	{@render children?.()}
{/if}

<style>
	.state {
		padding: var(--hx-space-14);
		border: var(--hx-border-thin) solid var(--hx-color-border);
		border-radius: var(--hx-radius-sheet);
		background: var(--hx-color-surface);
	}
</style>
