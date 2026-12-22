<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_bn5dkeye42 -->
<script lang="ts">
	import EmptyMessage from '../../../../reports/src/components/projects-sessions/hub-home/EmptyMessage.svelte';
	import { scheduleMonth } from '../../lib/factories/schedulesView';
	import type { SchedulesModel } from '../../lib/factories/SchedulesFactory.calendar.types';
	import type { Snippet } from 'svelte';
	let {
		model,
		onDayPicked,
		onMonthChanged,
		children,
		loading = false,
		empty = false,
		unavailable = false,
		retry
	}: {
		model: SchedulesModel;
		onDayPicked: (day: string) => void;
		onMonthChanged: (day: string) => void;
		children?: Snippet;
		/** The data is still on its way. */
		loading?: boolean;
		/** There is nothing to show. */
		empty?: boolean;
		/** The data could not be read. */
		unavailable?: boolean;
		retry?: () => void;
	} = $props();
</script>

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
{#if loading || empty || unavailable}
	<hx-div class="state" data-part="ScheduleCalendar" data-harness-component="schedule-calendar">
		{#if loading}<EmptyMessage kind="loading" bars text="Loading…" />
		{:else if unavailable}<EmptyMessage
				title="Could not load"
				text="The main Mac is not answering."
				{retry}
			/>
		{:else}<EmptyMessage title="Nothing scheduled" text="" />{/if}
	</hx-div>
{:else}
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
{/if}
{@render children?.()}

<style>
	.state {
		padding: var(--hx-space-14) var(--hx-space-14);
		border: var(--hx-border-thin) solid var(--hx-color-border);
		border-radius: var(--hx-radius-sheet);
		background: var(--hx-color-surface);
	}
</style>
