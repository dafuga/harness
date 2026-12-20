<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_awziwoycg4 -->
<script lang="ts">
	import { tick } from 'svelte';
	import { flashSearchTarget } from '$reports/components/projects-sessions/hub-home/SearchWindow.state.svelte';
	import { workspaceHost } from '$reports/components/projects-sessions/hub-home/hubPersonalWorkspaceNavigation.svelte';
	const host = workspaceHost();
	import Pill from '$reports/components/explorer-ui/explorer-kit/Pill.svelte';
	import type { HomeRun } from '$reports/lib/projects-sessions/hub-home/hubHome.types';
	import ListRow from '$reports/components/projects-sessions/hub-home/ListRow.svelte';
	import PageHeader from '../shared-primitives/PageHeader.svelte';
	import ScopeSwitch from '../shared-primitives/ScopeSwitch.svelte';
	import ScheduleCalendar from '../shared-primitives/ScheduleCalendar.svelte';
	import { jobCommand, jobSummary, projectSchedules } from '../../lib/factories/SchedulesFactory';
	import type { BuiltReminderItem, BuiltRemindersInput } from './builtRemindersView.types';
	import '../shared-primitives/tasks.css';
	import '../shared-primitives/schedules.css';
	let {
		input,
		runs,
		timeZone = 'Europe/Lisbon',
		open,
		jobTapped,
		jobDisabled,
		onNewReminder,
		done,
		actionable
	}: {
		input: BuiltRemindersInput;
		runs: HomeRun[] | null;
		timeZone?: string;
		jobTapped?: (job: HomeRun, index: number) => void;
		jobDisabled?: (job: HomeRun) => boolean;
		open: (item: BuiltReminderItem, event: MouseEvent) => void;
		onNewReminder?: (
			event: MouseEvent,
			date?: string,
			scope?: BuiltRemindersInput['scope']
		) => void;
		done: (item: BuiltReminderItem) => void;
		actionable: (item: BuiltReminderItem) => boolean;
	} = $props();
	const tabs = ['Reminders', 'Repeating jobs', 'Calendar'];
	let tab = $state('Reminders');
	$effect(() => {
		const hit = host?.target();
		if (!hit || hit.kind === 'task') return;
		filter = 'both';
		tab = hit.kind === 'job' ? 'Repeating jobs' : 'Reminders';
		void tick().then(() => {
			if (host?.target() === hit) flashSearchTarget(hit.id);
		});
	});
	let selected = $state<string>();
	let filter = $state<BuiltRemindersInput['scope']>();
	const scope = $derived(filter ?? input.scope);
	const model = $derived(projectSchedules({ ...input, scope, runs, timeZone, selected }));
	const summary = $derived(
		tab === tabs[1]
			? runs === null
				? 'Repeating jobs unavailable'
				: model.active + ' repeating jobs on · ' + (model.jobs.length - model.active) + ' paused'
			: model.due + ' due now · ' + (model.reminders.length - model.due) + ' coming up'
	);
	const areas = $derived(scope === 'both' ? ['work', 'personal'] : [scope]);
	function pick(day: string) {
		selected = day;
	}
	let confirmation: HTMLDialogElement;
	let chosen = $state.raw<{ job: HomeRun; index: number } | null>(null);
	function choose(job: HomeRun, index: number) {
		if (jobDisabled?.(job) || !jobCommand(job, index, job.id)) return;
		chosen = { job, index };
		confirmation.showModal();
	}
	function accept() {
		const choice = chosen;
		confirmation.close();
		if (
			!choice ||
			jobDisabled?.(choice.job) ||
			!jobCommand(choice.job, choice.index, choice.job.id)
		)
			return;
		jobTapped?.(choice.job, choice.index);
	}
</script>

{#snippet list(title: string, rows: typeof model.selectedRows, empty: string)}
	{@const due = rows.filter((row) => row.item?.dueNow).length}
	<hx-section class="card">
		<hx-div class="sec"
			><hx-h2>{title}</hx-h2>
			{#if due}<Pill variant="compact" tone="warn">{due} due now</Pill>{/if}
		</hx-div>
		{#each rows as row (row.key)}
			{@const item = row.item}
			<hx-div data-id={item?.reminder.itemId ?? row.job?.id}
				>{#if item}
					<ListRow
						title={item.title}
						quietLine={[item.dueLabel, item.sourceLabel].filter(Boolean).join(' · ')}
						dotColor={item.dueNow ? 'warn' : undefined}
						open={(event) => open(item, event)}
						buttons={actionable(item) ? [{ label: 'Snooze' }, { label: 'Done', tone: 'ok' }] : []}
						buttonTapped={(index, event) => (index === 0 ? open(item, event) : done(item))}
					/>
				{:else if row.job}
					<ListRow
						title={row.title}
						quietLine={jobSummary(row.job, timeZone)}
						buttons={jobTapped && jobCommand(row.job, 1, row.key)
							? [
									{ label: 'Run now', disabled: row.job.paused || jobDisabled?.(row.job) },
									{ label: row.job.paused ? 'Resume' : 'Pause', disabled: jobDisabled?.(row.job) }
								]
							: []}
						buttonTapped={(index) => row.job && choose(row.job, index)}
						dotColor={row.job.paused ? undefined : 'ok'}
					/>
				{/if}</hx-div
			>
		{:else}
			<hx-p class="sub">{empty}</hx-p>
		{/each}
	</hx-section>
{/snippet}
<hx-div
	class="opus-tasks schedules"
	data-part="SchedulesPage"
	data-harness-component="schedules-page"
>
	<hx-main class="page">
		<PageHeader title="Schedules" {summary}
			><ScopeSwitch
				scope={scope === 'both' ? 'all' : scope}
				onChange={(value) => (filter = value === 'all' ? 'both' : value)}
			/></PageHeader
		>
		<hx-div class="row controls"
			><hx-div class="seg" role="group" aria-label="Schedule view">
				{#each tabs as name (name)}<hx-button
						type="button"
						class={tab === name ? 'on' : ''}
						aria-pressed={tab === name}
						onclick={() => (tab = name)}>{name}</hx-button
					>{/each}
			</hx-div>{#if onNewReminder && tab !== tabs[1]}
				<hx-button
					class="btn sm pri"
					type="button"
					onclick={(event: MouseEvent) =>
						onNewReminder?.(event, tab === tabs[2] ? model.selected : undefined, scope)}
					>New reminder</hx-button
				>
			{/if}</hx-div
		>
		{#if input.live === null && tab !== tabs[1]}<hx-p class="sub" role="status"
				>Live reminders unavailable.</hx-p
			>{/if}
		{#if tab === tabs[2]}
			<ScheduleCalendar {model} onDayPicked={pick} onMonthChanged={pick}>
				{@render list(model.dayHeading, model.selectedRows, 'Nothing on this day.')}
			</ScheduleCalendar>
		{:else if tab === tabs[1]}
			{@render list(
				'Repeating jobs',
				model.jobs,
				runs === null ? 'Repeating jobs unavailable.' : 'No repeating jobs here.'
			)}
		{:else}
			<hx-div class={scope === 'both' ? 'two' : ''}>
				{#each areas as area (area)}
					{@render list(
						area === 'work' ? 'Work' : 'Personal',
						model.reminders.filter((row) => row.area === area),
						'No reminders here.'
					)}
				{/each}
			</hx-div>
		{/if}
		<hx-dialog bind:this={confirmation} aria-labelledby="job-title" onclose={() => (chosen = null)}>
			{#if chosen}
				{@const action = jobCommand(chosen.job, chosen.index, chosen.job.id)?.text}
				<hx-h2 id="job-title">{action} “{chosen.job.title}”?</hx-h2>
				<hx-div class="row">
					<hx-button type="button" class="btn" onclick={() => confirmation.close()}
						>Cancel</hx-button
					>
					<hx-button type="button" class="btn pri" onclick={accept}>{action}</hx-button>
				</hx-div>
			{/if}
		</hx-dialog>
	</hx-main>
</hx-div>

<style>
	:global(.controls) {
		justify-content: space-between;
	}
	dialog {
		width: min(390px, 90vw);
		border: 1px solid var(--line);
		border-radius: 18px;
		color: var(--ink);
		background: var(--surface);
		padding: 22px;
		overflow-wrap: anywhere;
	}
	dialog::backdrop {
		background: var(--scrim);
	}
	dialog :global(.row) {
		margin-top: 18px;
		justify-content: flex-end;
	}
</style>
