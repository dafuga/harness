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
	import PageHeader from '../../../../reports/src/components/projects-sessions/hub-home/PageHeader.svelte';
	import ScopeSwitch from '$reports/components/projects-sessions/hub-home/ScopeSwitch.svelte';
	import SchedulesCalendar from './SchedulesCalendar.svelte';
	import SchedulesJobs from './SchedulesJobs.svelte';
	import { jobCommand, projectSchedules } from '../../lib/factories/SchedulesFactory';
	import { projectSchedulesCalendar } from '../../lib/factories/SchedulesFactory.calendar';
	import { projectSchedulesJobs } from '../../lib/factories/SchedulesFactory.jobs';
	import type { BuiltReminderItem, BuiltRemindersInput } from './builtRemindersView.types';
	import '../shared-primitives/tasks.css';
	import '../shared-primitives/schedules.css';
	let {
		input,
		runs,
		loading = false,
		timeZone = 'Europe/Lisbon',
		open,
		jobTapped,
		jobDisabled,
		done,
		actionable,
		sessionFor
	}: {
		input: BuiltRemindersInput;
		runs: HomeRun[] | null;
		loading?: boolean;
		timeZone?: string;
		jobTapped?: (job: HomeRun, index: number) => void;
		jobDisabled?: (job: HomeRun) => boolean;
		open: (item: BuiltReminderItem, event: MouseEvent) => void;
		done: (item: BuiltReminderItem) => void;
		actionable: (item: BuiltReminderItem) => boolean;
		sessionFor?: (item: BuiltReminderItem) => { agent: string; start: () => void } | undefined;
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
	const compact = $derived(tab === tabs[0] && !model.reminders.length && input.scope === 'both' && scope === 'both' && !runs?.length && !input.stored.length);
	const calendarView = $derived(
		projectSchedulesCalendar({ ...input, scope, runs, timeZone, selected, loading })
	);
	const jobsView = $derived(
		projectSchedulesJobs({ ...input, scope, runs, timeZone, selected, loading })
	);
	const summary = $derived(
		tab === tabs[1]
			? jobsView.state === 'error'
				? 'Repeating jobs unavailable'
				: jobsView.state === 'loading'
					? 'Loading…'
					: jobsView.active + ' repeating jobs on · ' + jobsView.pausedCount + ' paused'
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
			{@const session = item ? sessionFor?.(item) : undefined}
			<hx-div data-id={item?.reminder.itemId}
				>{#if item}
					<ListRow
						title={item.title}
						quietLine={[item.dueLabel, item.sourceLabel, session ? session.agent + ' can do this' : ''].filter(Boolean).join(' · ')}
						dotColor={item.dueNow ? 'warn' : undefined}
						open={(event) => open(item, event)}
						buttons={actionable(item) ? [{ label: 'Snooze' }, session ? { label: 'Start session' } : { label: 'Done', tone: 'ok' }] : []}
						buttonTapped={(index, event) => (index === 0 ? open(item, event) : session ? session.start() : done(item))}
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
		{#if !compact}
			<PageHeader title="Schedules" {summary}>
				<ScopeSwitch iconsOnly value={scope} onChange={(value) => (filter = value)} />
			</PageHeader>
			<hx-div class="row controls">
				<hx-div class="seg" role="group" aria-label="Schedule view">
					{#each tabs as name (name)}<hx-button type="button" class={tab === name ? 'on' : ''} aria-pressed={tab === name} onclick={() => (tab = name)}>{name}</hx-button>{/each}
				</hx-div>
			</hx-div>
		{:else}
			<hx-div class="compact-head">
				<hx-h1 class="compact-title">Schedules</hx-h1>
				<hx-div class="compact-nav" role="group" aria-label="Schedule view">
					<hx-button type="button" class="compact-link" onclick={() => (tab = tabs[1])}>Repeating jobs</hx-button>
					<hx-button type="button" class="compact-link" onclick={() => (tab = tabs[2])}>Calendar</hx-button>
				</hx-div>
			</hx-div>
		{/if}
		{#if tab === tabs[2]}
			<SchedulesCalendar
				view={calendarView}
				{timeZone}
				onDayPicked={pick}
				onMonthChanged={pick}
				{open}
				{done}
				{actionable}
				interactiveJobs={!!jobTapped}
				{jobDisabled}
				onJobChoose={choose}
			/>
		{:else if tab === tabs[1]}
			<SchedulesJobs view={jobsView} interactive={!!jobTapped} {jobDisabled} onChoose={choose} />
		{:else}
			{#if compact && loading}
				<hx-p class="sub compact-loading" role="status">Loading…</hx-p>
				<hx-div class={scope === 'both' ? 'two' : ''}>
					{#each [1, 2, 3, 4, 5, 6] as n (n)}<hx-section class="card skeleton compact-skeleton" aria-hidden="true"></hx-section>{/each}
				</hx-div>
			{:else if compact && input.live === null}
				<hx-section class="card compact-unavailable"><hx-h2>This page could not load</hx-h2><hx-p class="sub">Live reminders unavailable.</hx-p><hx-button type="button" class="btn compact-retry" onclick={() => location.reload()}>Try again</hx-button></hx-section>
			{:else if compact}
				<hx-section class="card center compact-empty"><hx-h2>Nothing scheduled</hx-h2><hx-p class="sub">Ask an agent to remind you, or to do something every day.</hx-p></hx-section>
			{:else if loading && !model.reminders.length}
				<hx-p class="sub" role="status">Loading…</hx-p>
				<hx-div class={scope === 'both' ? 'two' : ''}>
					{#each [1, 2, 3, 4, 5, 6] as n (n)}<hx-section class="card skeleton" aria-hidden="true"><hx-div class="skel-line"></hx-div><hx-div class="skel-line short"></hx-div></hx-section>{/each}
				</hx-div>
			{:else if input.live === null && !model.reminders.length}
				<hx-section class="card center"><hx-h2>This page could not load</hx-h2><hx-p class="sub">Live reminders unavailable.</hx-p><hx-button type="button" class="btn" onclick={() => location.reload()}>Try again</hx-button></hx-section>
			{:else if !model.reminders.length}
				<hx-section class="card center"><hx-h2>No reminders</hx-h2><hx-p class="sub">Keep a date or a repeating task here.</hx-p></hx-section>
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
	:global(.schedules .controls) {
		justify-content: flex-start;
	}
	.schedules :global(.li) {
		gap: var(--hx-space-12);
		padding: var(--hx-space-12) 0;
	}
	.schedules :global(.li:not(:has(.dot))::before) {
		content: '';
		flex: none;
		width: 8px;
		height: 8px;
		border-radius: var(--hx-radius-round);
		background: color-mix(in srgb, var(--ink) 35%, transparent);
	}
	.schedules :global(.li .t strong) {
		font-size: var(--hx-type-size-setting);
		line-height: var(--hx-style-leading-snug);
	}
	.schedules :global(.li .sub) {
		font-size: var(--hx-type-size-compact-plus);
		line-height: var(--hx-style-leading-normal);
		margin-top: var(--hx-space-2);
	}
	.schedules :global(.li:has(.dot) .sub) {
		color: var(--warn);
	}
	.schedules :global(.li .actions) {
		gap: var(--hx-space-8);
	}
	.schedules :global(.li .actions .btn) {
		font-size: var(--hx-type-size-compact);
		font-weight: var(--hx-style-weight-semibold);
		padding: 0 var(--hx-space-12);
		height: 32px;
	}
	.schedules :global(.li .actions .btn.ok::before) {
		content: '✓ ';
	}
	.schedules :global(.li .actions .btn:last-child:not(.ok)) {
		background: var(--accent);
		color: var(--bg);
	}
	.center {
		text-align: center;
	}
	.schedules .compact-head {
		display: flex;
		align-items: center;
		justify-content: space-between;
		min-height: 20px;
	}
	.schedules .compact-title {
		display: none;
		margin: 0;
	}
	@media (min-width: 641px) {
		.schedules .compact-head {
			min-height: 30px;
			padding-bottom: var(--hx-space-20);
		}
		.schedules .compact-title {
			display: block;
		}
	}
	.schedules .compact-nav {
		display: flex;
		gap: var(--hx-space-16);
		margin: 0;
	}
	.schedules .compact-link {
		padding: 0;
		border: 0;
		background: transparent;
		color: var(--ink);
		font-size: var(--hx-type-size-compact);
	}
	.schedules .compact-empty,
	.schedules .compact-unavailable {
		margin-top: 0;
	}
	.schedules .compact-loading {
		margin-top: var(--hx-space-20);
	}
	.schedules .compact-empty {
		padding: var(--hx-space-24) var(--hx-space-16);
		border: var(--hx-border-thin) dashed var(--line);
		background: transparent;
	}
	.schedules .compact-unavailable {
		text-align: left;
	}
	.schedules .compact-unavailable hx-h2 {
		font-size: var(--hx-type-size-base);
	}
	.schedules .compact-unavailable .sub {
		font-size: var(--hx-type-size-compact-plus);
		line-height: var(--hx-style-leading-normal);
		color: var(--hx-color-text-muted);
	}
	.schedules .compact-retry {
		height: 42px;
		margin-top: var(--hx-space-12);
		padding: 0 var(--hx-space-18);
		border-radius: var(--hx-radius-pill);
		background: var(--accent);
		color: var(--bg);
	}
	.schedules .compact-skeleton {
		height: 120px;
	}
	.skeleton {
		display: grid;
		gap: var(--hx-space-12);
	}
	.skel-line {
		height: 14px;
		border-radius: var(--hx-radius-compact);
		background: color-mix(in srgb, var(--ink) 12%, transparent);
	}
	.skel-line.short {
		width: 55%;
	}
	dialog {
		width: min(390px, 90vw);
		border: var(--hx-border-thin) solid var(--line);
		border-radius: var(--hx-radius-card-lg);
		color: var(--ink);
		background: var(--surface);
		padding: var(--hx-space-22);
		overflow-wrap: anywhere;
	}
	dialog::backdrop {
		background: var(--scrim);
	}
	:global(.schedules dialog .row) {
		margin-top: var(--hx-space-18);
		justify-content: flex-end;
	}
	@media (max-width: 640px) {
		.schedules .compact-head {
			justify-content: space-between;
		}
		.schedules :global(.card) {
			padding: var(--hx-space-16);
		}
		.schedules :global(.li .sub) {
			margin-top: var(--hx-space-2);
		}
		.schedules :global(.li:has(.dot) .sub) {
			color: var(--warn);
		}
		.schedules :global(.li .actions .btn) {
			height: 32px;
		}
	}
</style>
