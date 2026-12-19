<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_idmjszhc22 -->
<script lang="ts">
	import { reminderDraft } from '$reports/lib/projects-sessions/hub-home/reminderTimes';
	import { SvelteMap } from 'svelte/reactivity';
	import SchedulesPage from './SchedulesPage.svelte';
	import { onMount, tick } from 'svelte';
	import HubHomeReminderDetail from '$reports/components/projects-sessions/hub-home/HubHomeReminderDetail.svelte';
	import HubNewReminderDialog from '$reports/components/projects-sessions/hub-home/HubNewReminderDialog.svelte';
	import { todayIso } from '$reports/lib/projects-sessions/hub-home/hubCalendarModel';
	import { jobCommand } from '../../lib/factories/SchedulesFactory';
	import type {
		HomeRun,
		HomeChatReceipt
	} from '$reports/lib/projects-sessions/hub-home/hubHome.types';
	import HubRemindersPage from '../../built/pages/HubRemindersPage.svelte';
	import type { HubRemindersRow } from '../../built/pages/HubRemindersPage.types';
	import { builtRemindersView, reminderCommand, reminderCreator } from './builtRemindersView';
	import type { BuiltReminderItem } from './builtRemindersView.types';
	import type { HubBuiltRemindersProps } from './HubBuiltReminders.types';

	let {
		reminders,
		runs = null,
		stored,
		scope,
		now,
		send,
		receipt,
		createReminder
	}: HubBuiltRemindersProps = $props();
	let useSchedules = $state(true);
	onMount(() => {
		useSchedules = new URLSearchParams(window.location.search).get('hub') !== 'legacy';
	});
	const view = $derived(builtRemindersView({ live: reminders, stored, scope, now }));
	let detail = $state.raw<BuiltReminderItem | null>(null);
	let trigger: HTMLElement | null = null;
	let creating = $state(false);
	let selectedDate = $state<string>();
	const saveReminder = reminderCreator(
		(input) => send(input),
		(id) => receipt(id)
	);
	let busy = $state(false);
	let status = $state.raw<{ key: string; text: string } | null>(null);
	/** The armed time already acted on; the buttons return when the Tracker lists a new one. */
	const acted = new SvelteMap<string, string>();
	const refused = 'Not changed: the reminder moved, or your Mac needs the latest Harness app.';
	const actionable = (item: BuiltReminderItem) =>
		item.live && acted.get(item.key) !== item.reminder.at;

	function show(item: BuiltReminderItem, event: MouseEvent) {
		trigger = event.currentTarget as HTMLElement;
		detail = item;
	}
	function rows(items: BuiltReminderItem[]): HubRemindersRow[] {
		return items.map((item) => ({
			title: item.title,
			dueLabel: item.dueLabel,
			sourceLabel: item.sourceLabel,
			showActions: actionable(item),
			onOpen: (event) => show(item, event),
			onDone: () => void tap(item),
			onSnooze: (event) => show(item, event)
		}));
	}
	async function closeDetail() {
		detail = null;
		await tick();
		trigger?.focus({ preventScroll: true });
	}
	async function tap(item: BuiltReminderItem, until?: string) {
		if (busy) return;
		const message = reminderCommand(item.reminder, crypto.randomUUID(), until);
		busy = true;
		status = { key: item.key, text: 'Sending…' };
		try {
			await follow(item, message.id, await send(message));
		} catch {
			status = { key: item.key, text: 'Could not send. Try again.' };
		} finally {
			busy = false;
		}
	}
	function settle(item: BuiltReminderItem, text: string, done: boolean) {
		if (done) acted.set(item.key, item.reminder.at);
		else acted.delete(item.key);
		status = { key: item.key, text };
		if (done) detail = null;
	}
	async function follow(item: BuiltReminderItem, id: string, result: HomeChatReceipt) {
		if (result.status === 'queued') settle(item, 'Waiting for your Mac…', true);
		for (let attempt = 0; attempt < 15 && result.status === 'queued'; attempt++) {
			await new Promise((done) => setTimeout(done, 2000));
			result = await receipt(id).catch(() => result);
		}
		if (result.status === 'sent') settle(item, 'Saved', true);
		else if (result.status === 'refused') settle(item, refused, false);
		else status = { key: item.key, text: 'Your Mac has not confirmed it yet.' };
	}
	function jobDisabled(job: HomeRun) {
		return busy || acted.get('job-' + job.id) === jobCommand(job, 1, job.id)?.jobVersion;
	}
	async function jobTapped(job: HomeRun, index: number) {
		const message = jobCommand(job, index, crypto.randomUUID());
		if (!message || jobDisabled(job)) return;
		const key = 'job-' + job.id;
		busy = true;
		acted.set(key, message.jobVersion);
		status = { key, text: 'Waiting for your Mac…' };
		try {
			let result = await send(message);
			for (let n = 0; n < 15 && result.status === 'queued'; n++) {
				await new Promise((done) => setTimeout(done, 2000));
				result = await receipt(message.id);
			}
			if (result.status === 'refused') acted.delete(key);
			status = {
				key,
				text:
					result.status === 'sent'
						? index === 0
							? 'Run requested'
							: 'Schedule saved'
						: result.status === 'refused'
							? 'Not changed. Refresh the schedule and try again.'
							: 'Your Mac has not confirmed it yet.'
			};
		} catch {
			status = { key, text: 'Delivery unknown. Check the schedule before trying again.' };
		} finally {
			busy = false;
		}
	}
	function newReminder(_event: MouseEvent, date?: string) {
		selectedDate = date;
		creating = true;
	}
	const statusTitle = $derived(
		[...view.work.items, ...view.personal.items].find((item) => item.key === status?.key)?.title
	);
</script>

{#if useSchedules}
	<SchedulesPage
		input={{ live: reminders, stored, scope, now }}
		{runs}
		{jobTapped}
		{jobDisabled}
		open={show}
		onNewReminder={createReminder || reminders !== null ? newReminder : undefined}
		{actionable}
		done={(item) => void tap(item)}
	/>
{:else}
	<HubRemindersPage
		desktopChips={view.desktopChips}
		phoneChips={view.phoneChips}
		summary={view.summary}
		work={{ ...view.work, rows: rows(view.work.items) }}
		personal={{ ...view.personal, rows: rows(view.personal.items) }}
		helperText="Due first, then by time. A title opens its details, with Done and Snooze until."
		onNewReminder={newReminder}
	/>
{/if}

{#if status && !detail}
	<hx-p class="hbr-status" role="status">{statusTitle ? `${statusTitle}: ` : ''}{status.text}</hx-p>
{/if}

{#if detail}
	<HubHomeReminderDetail
		reminder={detail.reminder}
		title={detail.title}
		{now}
		{busy}
		status={status?.key === detail.key ? status.text : ''}
		actions={actionable(detail)}
		change={async (draft) => {
			if (!detail || busy) throw new Error('Reminder unavailable');
			const item = detail;
			busy = true;
			try {
				await saveReminder(draft ?? reminderDraft(item.reminder), item.reminder, !draft);
				status = { key: item.key, text: draft ? 'Reminder saved' : 'Reminder cancelled' };
			} finally {
				busy = false;
			}
		}}
		tap={(until) => detail && void tap(detail, until)}
		close={() => void closeDetail()}
	/>
{/if}

{#if creating}
	<HubNewReminderDialog
		{scope}
		date={selectedDate ?? todayIso(now)}
		onSubmit={createReminder ?? saveReminder}
		onClose={() => (creating = false)}
	/>
{/if}

<style>
	.hbr-status {
		margin: 0;
		padding: 0 var(--hx-space-24) var(--hx-space-16);
		color: var(--hx-color-text-muted);
		font-size: var(--hx-type-size-sm);
	}
</style>
