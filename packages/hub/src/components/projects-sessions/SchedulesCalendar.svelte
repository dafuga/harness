<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_jp2xm5myfd -->
<script lang="ts">
	import ListRow from '$reports/components/projects-sessions/hub-home/ListRow.svelte';
	import type { HomeRun } from '$reports/lib/projects-sessions/hub-home/hubHome.types';
	import ScheduleCalendar from '../shared-primitives/ScheduleCalendar.svelte';
	import { jobCommand, jobSummary } from '../../lib/factories/schedulesView';
	import type { SchedulesCalendarView } from '../../lib/factories/SchedulesFactory.calendar.types';
	import type { BuiltReminderItem } from './builtRemindersView.types';
	import '../shared-primitives/schedules-switch.css';
	let {
		view,
		timeZone = 'Europe/Lisbon',
		onDayPicked,
		onMonthChanged,
		open,
		done,
		actionable,
		interactiveJobs = false,
		jobDisabled,
		onJobChoose
	}: {
		view: SchedulesCalendarView;
		timeZone?: string;
		onDayPicked: (day: string) => void;
		onMonthChanged: (day: string) => void;
		open: (item: BuiltReminderItem, event: MouseEvent) => void;
		done: (item: BuiltReminderItem) => void;
		actionable: (item: BuiltReminderItem) => boolean;
		/** Show job actions on the chosen day only when the page can act on a job. */
		interactiveJobs?: boolean;
		jobDisabled?: (job: HomeRun) => boolean;
		onJobChoose?: (job: HomeRun, index: number) => void;
	} = $props();
</script>

<hx-div data-part="SchedulesCalendar" data-harness-component="schedules-calendar">
	{#if view.state === 'loading' || !view.model}
		<hx-p class="sub" role="status">{view.message}</hx-p>
	{:else}
		{#if view.state === 'error' && view.message}
			<hx-p class="sub" role="status">{view.message}</hx-p>
		{/if}
		<ScheduleCalendar model={view.model} {onDayPicked} {onMonthChanged}>
			<hx-section class="card">
				<hx-div class="sec"><hx-h2>{view.model.dayHeading}</hx-h2></hx-div>
				{#each view.model.selectedRows as row (row.key)}
					{@const item = row.item}
					{#if item}
						<ListRow
							title={item.title}
							quietLine={[item.dueLabel, item.sourceLabel].filter(Boolean).join(' · ')}
							dotColor={item.dueNow ? 'warn' : undefined}
							open={(event) => open(item, event)}
							buttons={actionable(item) ? [{ label: 'Snooze' }, { label: 'Done', tone: 'ok' }] : []}
							buttonTapped={(index, event) => (index === 0 ? open(item, event) : done(item))}
						/>
					{:else if row.job && interactiveJobs && onJobChoose}
						<ListRow
							title={row.title}
							quietLine={jobSummary(row.job, timeZone, view.now ?? undefined)}
							dotColor={row.job.paused ? undefined : 'ok'}
						>
							{#snippet actions()}
								<hx-div class="row actions" data-field="buttons">
									<hx-button
										type="button"
										class="btn sm"
										disabled={row.job?.paused ||
											!jobCommand(row.job, 0, row.key) ||
											jobDisabled?.(row.job)}
										onclick={() => row.job && onJobChoose(row.job, 0)}>Run now</hx-button
									>
									<hx-button
										type="button"
										class="jobsw"
										role="switch"
										aria-checked={!row.job?.paused}
										aria-label={row.title + (row.job?.paused ? ' resume' : ' pause')}
										disabled={!jobCommand(row.job, 1, row.key) || jobDisabled?.(row.job)}
										onclick={() => row.job && onJobChoose(row.job, 1)}
										><hx-span class="track" aria-hidden="true"></hx-span></hx-button
									>
								</hx-div>
							{/snippet}
						</ListRow>
					{:else if row.job}
						<ListRow
							title={row.title}
							quietLine={jobSummary(row.job, timeZone, view.now ?? undefined)}
							dotColor={row.job.paused ? undefined : 'ok'}
						/>
					{/if}
				{:else}
					<hx-p class="sub">Nothing on this day.</hx-p>
				{/each}
			</hx-section>
		</ScheduleCalendar>
	{/if}
</hx-div>
