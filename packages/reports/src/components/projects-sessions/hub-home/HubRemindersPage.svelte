<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<!-- @harness-view overview -->
<!-- @harness-uid u_ggh5elbpyn -->
<script lang="ts">
	import type {
		HomeChatReceipt,
		HomeReminder
	} from '$reports/lib/projects-sessions/hub-home/hubHome.types';
	import { reminderNextTime } from '$reports/lib/projects-sessions/hub-home/reminderTimes';
	import type { SendHomeChat } from './hubHomeView.types';
	import HubHomeReminders from './HubHomeReminders.svelte';

	/** The Reminders page: Work and Personal side by side, each with Done and Snooze. */
	let {
		reminders,
		now,
		send,
		receipt
	}: {
		/** Null until a computer that lists reminders has answered. */
		reminders: HomeReminder[] | null;
		now: number;
		send: SendHomeChat;
		receipt: (id: string) => Promise<HomeChatReceipt>;
	} = $props();
	const dueNow = $derived((reminders ?? []).filter((r) => reminderNextTime(r, now).due).length);
	const summary = $derived(
		reminders === null
			? 'Waiting for your Mac…'
			: `${reminders.length} in the next 14 days${dueNow ? ` · ${dueNow} due now` : ''}`
	);
</script>

<hx-main class="hh-reminders-page" data-harness-component="hub-reminders-page">
	<hx-p class="hh-reminders-summary" role="status">{summary}</hx-p>
	{#if reminders}
		<HubHomeReminders {reminders} {now} {send} {receipt} />
	{/if}
</hx-main>

<style>
	.hh-reminders-page {
		display: grid;
		gap: var(--hx-space-16);
		padding: var(--hx-space-24) var(--hx-space-16);
	}
	.hh-reminders-summary {
		margin: 0;
		font-size: var(--hx-type-size-xs);
		color: var(--hx-color-text-muted);
	}
</style>
