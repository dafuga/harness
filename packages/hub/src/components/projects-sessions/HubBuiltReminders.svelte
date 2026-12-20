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
	import * as views from './builtRemindersView';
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
	const view = $derived(views.builtRemindersView({ live: reminders, stored, scope, now }));
	const allItems = $derived(views.scheduleReminders({ live: reminders, stored, scope, now }));
	let detail = $state.raw<BuiltReminderItem | null>(null);
	let trigger: HTMLElement | null = null;
	let creating = $state(false);
	let selectedDate = $state<string>();
	let selectedScope = $state<HubBuiltRemindersProps['scope']>();
	const saveReminder = views.reminderCreator(
		(m) => send(m),
		(id) => receipt(id)
	);
	let busy = $state(false);
	let status = $state.raw<{ key: string; text: string } | null>(null);
	/** The armed time already acted on; the buttons return when the Tracker lists a new one. */
	const acted = new SvelteMap<string, string>();
	const refused = 'Not changed: the reminder moved, or your Mac needs the latest Harness app.';
	const actionable = (item: BuiltReminderItem) =>
		item.live && acted.get(item.key) !== item.reminder.at;
	const jobKey = (job: HomeRun) => 'job-' + job.source + '-' + job.id;

	async function pollReceipt(id: string, first: HomeChatReceipt): Promise<HomeChatReceipt> {
		let result = first;
		for (let n = 0; n < 15 && result.status === 'queued'; n++) {
			await new Promise((done) => setTimeout(done, 2000));
			result = await receipt(id).catch(() => result);
		}
		return result.id === id ? result : { id, status: 'queued' };
	}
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
		const message = views.reminderCommand(item.reminder, crypto.randomUUID(), until);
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
	async function follow(item: BuiltReminderItem, id: string, first: HomeChatReceipt) {
		if (first.status === 'queued') settle(item, 'Waiting for your Mac…', true);
		const result = await pollReceipt(id, first);
		if (result.status === 'sent') settle(item, 'Saved', true);
		else if (result.status === 'refused') settle(item, refused, false);
		else status = { key: item.key, text: 'Your Mac has not confirmed it yet.' };
	}
	function jobDisabled(job: HomeRun) {
		return busy || acted.get(jobKey(job)) === jobCommand(job, 1, job.id)?.jobVersion;
	}
	async function jobTapped(job: HomeRun, index: number) {
		const message = jobCommand(job, index, crypto.randomUUID());
		if (!message || jobDisabled(job)) return;
		const key = jobKey(job);
		busy = true;
		acted.set(key, message.jobVersion);
		status = { key, text: 'Waiting for your Mac…' };
		try {
			const result = await pollReceipt(message.id, await send(message));
			if (result.status === 'refused') acted.delete(key);
			const text =
				result.status === 'sent'
					? index === 0
						? 'Run requested'
						: 'Schedule saved'
					: result.status === 'refused'
						? 'Not changed. Refresh the schedule and try again.'
						: 'Your Mac has not confirmed it yet.';
			status = { key, text };
		} catch {
			status = { key, text: 'Delivery unknown. Check the schedule before trying again.' };
		} finally {
			busy = false;
		}
	}
	function newReminder(_event: MouseEvent, date?: string, nextScope?: typeof scope) {
		selectedDate = date;
		selectedScope = nextScope;
		creating = true;
	}
	const statusTitle = $derived(
		allItems.find((item) => item.key === status?.key)?.title ??
			runs?.find((job) => jobKey(job) === status?.key)?.title
	);
	async function changeReminder(draft: Parameters<typeof saveReminder>[0] | null) {
		if (!detail || busy) throw new Error('Reminder unavailable');
		const item = detail;
		busy = true;
		try {
			await saveReminder(draft ?? reminderDraft(item.reminder), item.reminder, !draft);
			if (!draft) acted.set(item.key, item.reminder.at);
			status = { key: item.key, text: draft ? 'Reminder saved' : 'Reminder cancelled' };
		} finally {
			busy = false;
		}
	}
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
		change={changeReminder}
		tap={(until) => detail && void tap(detail, until)}
		close={() => void closeDetail()}
	/>
{/if}

{#if creating}
	<HubNewReminderDialog
		scope={selectedScope ?? scope}
		date={selectedDate ?? todayIso(now)}
		onSubmit={createReminder ?? saveReminder}
		onClose={() => ((creating = false), (selectedScope = undefined))}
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
