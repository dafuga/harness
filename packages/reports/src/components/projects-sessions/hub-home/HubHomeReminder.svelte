<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<!-- @harness-uid u_wppzl5o65z -->
<script lang="ts">
	import { MediaQuery } from 'svelte/reactivity';
	import { slide } from 'svelte/transition';
	import HarnessIcon from '$reports/components/explorer-ui/HarnessIcon.svelte';
	import type {
		HomeChatInput,
		HomeChatReceipt,
		HomeReminder
	} from '$reports/lib/projects-sessions/hub-home/hubHome.types';
	import { reminderShortTitle } from '$reports/lib/projects-sessions/hub-home/reminderShortTitle';
	import { reminderNextTime } from '$reports/lib/projects-sessions/hub-home/reminderTimes';
	import { tick } from 'svelte';
	import type { SendHomeChat } from './hubHomeView.types';
	import HubHomeReminderDetail from './HubHomeReminderDetail.svelte';
	import ListRow from './ListRow.svelte';

	let {
		reminder,
		now,
		send,
		receipt
	}: {
		reminder: HomeReminder;
		now: number;
		send: SendHomeChat;
		receipt: (id: string) => Promise<HomeChatReceipt>;
	} = $props();
	const reduceMotion = new MediaQuery('(prefers-reduced-motion: reduce)');
	let busy = $state(false);
	/** The control that opened the detail view, so focus returns to it. */
	let detail = $state.raw<HTMLElement | null>(null);
	let status = $state('');
	/** The armed time already acted on; the buttons return when the Tracker shows a new one. */
	let acted = $state<string | null>(null);
	const open = $derived(acted !== reminder.at);
	const next = $derived(reminderNextTime(reminder, now));
	const title = $derived(reminderShortTitle(reminder.title));
	/** One quiet line after the chip: where it belongs, how often it repeats and its deadline. */
	const facts = $derived(
		[reminder.project, reminder.repeats, next.deadline].filter(Boolean).join(' · ')
	);

	async function closeDetail() {
		const trigger = detail;
		detail = null;
		await tick();
		trigger?.focus({ preventScroll: true });
	}
	const refused = 'Not changed: the reminder moved, or your Mac needs the latest Harness app.';

	async function tap(until?: string) {
		if (busy) return;
		const message: HomeChatInput = {
			id: crypto.randomUUID(),
			agentId: 'personal',
			itemId: reminder.itemId,
			kind: until ? 'reminder-snooze' : 'reminder-done',
			question: null,
			text: until ? 'Snooze' : 'Done',
			armed: reminder.at,
			...(until && { until })
		};
		const armed = reminder.at;
		busy = true;
		status = 'Sending…';
		try {
			await follow(message.id, armed, await send(message));
		} catch {
			status = 'Could not send. Try again.';
		} finally {
			busy = false;
		}
	}

	async function follow(id: string, armed: string, result: HomeChatReceipt) {
		if (result.status === 'queued') {
			acted = armed;
			status = 'Waiting for your Mac…';
			detail = null;
		}
		for (let attempt = 0; attempt < 15 && result.status === 'queued'; attempt++) {
			await new Promise((done) => setTimeout(done, 2000));
			result = await receipt(id).catch(() => result);
		}
		if (result.status === 'sent') {
			acted = armed;
			status = 'Saved';
			detail = null;
		} else if (result.status === 'refused') {
			acted = null;
			status = refused;
		} else status = 'Your Mac has not confirmed it yet.';
	}
</script>

{#snippet reminderMeta()}
	<hx-span class="hh-reminder-meta">
		<hx-span class="hh-reminder-chip" data-tone={next.tone}>{next.label}</hx-span>
		{#if facts}<hx-span class="hh-reminder-facts">{facts}</hx-span>{/if}
	</hx-span>
{/snippet}
{#snippet reminderActions()}
	<hx-div class="hh-reminder-actions">
		<hx-button
			type="button"
			class="hh-reminder-icon"
			aria-label={`Done: ${title}`}
			disabled={busy}
			onclick={() => void tap()}
			><hx-span><HarnessIcon name="check" size={16} /></hx-span></hx-button
		>
		<hx-button
			type="button"
			class="hh-reminder-icon"
			aria-label={`Snooze: ${title}`}
			aria-haspopup="dialog"
			disabled={busy}
			onclick={(event) => (detail = event.currentTarget)}
			><hx-span><HarnessIcon name="clock" size={16} /></hx-span></hx-button
		>
	</hx-div>
{/snippet}

<hx-li
	class="hh-reminder"
	data-due={next.due}
	data-saved={status === 'Saved' && !open}
	out:slide|global={{ duration: reduceMotion.current ? 0 : 320 }}
>
	<ListRow
		{title}
		dotColor={next.due ? 'warn' : undefined}
		open={(event) => (detail = event.currentTarget as HTMLElement)}
		openPopup="dialog"
		openClass="hh-reminder-title"
		meta={reminderMeta}
		actions={open ? reminderActions : undefined}
	/>
	{#if status && !detail}<hx-p class="hh-reminder-status" role="status">{status}</hx-p>{/if}
	{#if detail}
		<HubHomeReminderDetail
			{reminder}
			{title}
			{now}
			{busy}
			{status}
			actions={open}
			tap={(until) => void tap(until)}
			close={() => void closeDetail()}
		/>
	{/if}
</hx-li>

<style>
	.hh-reminder > :global(.li) {
		grid-column: 1 / -1;
		display: flex;
		align-items: center;
		gap: var(--hx-space-8);
		min-width: 0;
	}
	.hh-reminder > :global(.li > .t) {
		position: relative;
		display: grid;
		flex: 1;
		align-content: center;
		gap: var(--hx-space-4);
		min-width: 0;
		min-height: var(--hx-space-44);
	}
	.hh-reminder > :global(.li > .dot) {
		flex: none;
		width: var(--hx-space-8);
		height: var(--hx-space-8);
		border-radius: var(--hx-radius-round);
		background: var(--home-accent);
	}
	.hh-reminder :global(.hh-reminder-title > strong) {
		font-weight: inherit;
	}
</style>
