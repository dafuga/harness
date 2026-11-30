<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<!-- @harness-uid u_m5oqh7ud2r -->
<script lang="ts">
	import '$reports/lib/styles/hub-home/personal-calendar.css';
	import {
		buildCalendarMonth,
		buildCalendarWeek,
		shiftMonth,
		shiftWeek,
		todayIso
	} from '$reports/lib/projects-sessions/hub-home/hubCalendarModel';
	import type {
		HubCalendarEntry,
		HubScope,
		NewReminderInput
	} from '$reports/lib/projects-sessions/hub-home/hubCalendarModel.types';
	import HubCalendarItemRow from './HubCalendarItemRow.svelte';
	import HubCalendarPhone from './HubCalendarPhone.svelte';
	import HubNewReminderDialog from './HubNewReminderDialog.svelte';

	let {
		entries,
		scope,
		now,
		onCreateReminder,
		onCompleteReminder
	}: {
		entries: readonly HubCalendarEntry[];
		scope: HubScope;
		/** The current time, in epoch milliseconds. */
		now: number;
		onCreateReminder?: (input: NewReminderInput) => Promise<void>;
		onCompleteReminder?: (id: string) => Promise<void>;
	} = $props();

	/** Set only after the reader picks a day or moves the view; otherwise today. */
	let pickedIso = $state<string | null>(null);
	let pickedMonth = $state<{ year: number; month: number } | null>(null);
	let listView = $state(false);
	let dialogOpen = $state(false);

	let today = $derived(todayIso(now));
	let selectedIso = $derived(pickedIso ?? today);
	let shown = $derived(
		pickedMonth ?? { year: Number(today.slice(0, 4)), month: Number(today.slice(5, 7)) }
	);
	let month = $derived(buildCalendarMonth(entries, { ...shown, selectedIso, scope, nowMs: now }));
	let week = $derived(buildCalendarWeek(entries, { selectedIso, scope, nowMs: now }));
	let listDays = $derived(month.cells.filter((cell) => cell.inMonth && cell.items.length > 0));

	function goToday(): void {
		pickedIso = null;
		pickedMonth = null;
	}
</script>

<hx-div class="hc-page" data-harness-component="calendar-page">
	<hx-div class="hc-desktop">
		<hx-div class="hc-head">
			<hx-h2 class="hc-title">{month.title}</hx-h2>
			<hx-div class="hc-head-actions">
				<hx-button class="hc-link" type="button" onclick={() => (listView = !listView)}>
					{listView ? 'Show calendar' : 'Show as a list'}
				</hx-button>
				<hx-button class="hc-secondary" type="button" onclick={goToday}>Today</hx-button>
				<hx-button
					class="hc-icon"
					type="button"
					aria-label="Previous month"
					onclick={() => (pickedMonth = shiftMonth(shown.year, shown.month, -1))}
				>
					‹
				</hx-button>
				<hx-button
					class="hc-icon"
					type="button"
					aria-label="Next month"
					onclick={() => (pickedMonth = shiftMonth(shown.year, shown.month, 1))}
				>
					›
				</hx-button>
			</hx-div>
		</hx-div>

		{#if listView}
			<hx-section class="hc-list" aria-label="Reminders by day">
				{#each listDays as day (day.iso)}
					<hx-section class="hc-card">
						<hx-h3 class="hc-card-head">{day.iso}</hx-h3>
						<hx-ul class="hc-rows">
							{#each day.items as item (item.id)}
								<HubCalendarItemRow {item} {scope} onComplete={onCompleteReminder} />
							{/each}
						</hx-ul>
					</hx-section>
				{:else}
					<hx-p class="hc-empty">Nothing in {month.title}.</hx-p>
				{/each}
			</hx-section>
		{:else}
			<hx-div class="hc-body">
				<hx-section class="hc-card hc-cal">
					<hx-div class="hc-wk" aria-hidden="true">
						{#each ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'] as weekday (weekday)}
							<hx-span>{weekday}</hx-span>
						{/each}
					</hx-div>
					<hx-div class="hc-month">
						{#each month.cells as cell (cell.iso)}
							<hx-button
								class="hc-day {cell.inMonth ? '' : 'hc-out'} {cell.isToday ? 'hc-today' : ''}"
								type="button"
								aria-pressed={cell.isSelected}
								aria-label="{cell.iso}, {cell.items.length} items"
								onclick={() => (pickedIso = cell.iso)}
							>
								<hx-span class="hc-num">{cell.day}</hx-span>
								{#each cell.items.slice(0, 3) as item (item.id)}
									<hx-span class="hc-ev hc-ev-{item.area}">{item.title}</hx-span>
								{/each}
								{#if cell.items.length > 3}
									<hx-span class="hc-more">{cell.items.length - 3} more</hx-span>
								{/if}
							</hx-button>
						{/each}
					</hx-div>
				</hx-section>

				<hx-div class="hc-stack">
					<hx-section class="hc-card">
						<hx-div class="hc-card-head">
							<hx-h3>{month.selectedHeading}</hx-h3>
							<hx-button class="hc-link" type="button" onclick={() => (dialogOpen = true)}>
								New reminder
							</hx-button>
						</hx-div>
						<hx-ul class="hc-rows">
							{#each month.selectedDayItems as item (item.id)}
								<HubCalendarItemRow {item} {scope} onComplete={onCompleteReminder} />
							{:else}
								<hx-li class="hc-empty">Nothing on this day.</hx-li>
							{/each}
						</hx-ul>
					</hx-section>
					<hx-section class="hc-card">
						<hx-div class="hc-card-head"><hx-h3>Next</hx-h3></hx-div>
						<hx-ul class="hc-rows">
							{#each month.nextItems as item (item.id)}
								<HubCalendarItemRow {item} {scope} onComplete={onCompleteReminder} />
							{:else}
								<hx-li class="hc-empty">Nothing coming up.</hx-li>
							{/each}
						</hx-ul>
					</hx-section>
				</hx-div>
			</hx-div>
		{/if}
	</hx-div>

	<HubCalendarPhone
		title={month.title}
		{week}
		{scope}
		onPick={(iso) => (pickedIso = iso)}
		onShift={(weeks) => (pickedIso = shiftWeek(selectedIso, weeks))}
		onNewReminder={() => (dialogOpen = true)}
		onComplete={onCompleteReminder}
	/>

	{#if dialogOpen}
		<HubNewReminderDialog
			{scope}
			date={selectedIso}
			onSubmit={onCreateReminder}
			onClose={() => (dialogOpen = false)}
		/>
	{/if}
</hx-div>
