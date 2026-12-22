<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<!-- @harness-uid u_mwajtmegd7 -->
<script lang="ts">
	import '$reports/lib/styles/project-overview-controls.css';
	import HubNewReminderDialog from './HubNewReminderDialog.svelte';
	import type { NewReminderInput } from '$reports/lib/projects-sessions/hub-home/hubCalendarModel.types';
	import { reminderDraft } from '$reports/lib/projects-sessions/hub-home/reminderTimes';
	import Modal from '$reports/components/shared-primitives/Modal.svelte';
	import DetailList from '$reports/components/shared-primitives/DetailList.svelte';
	import LinkifiedText from '$reports/components/shared-primitives/LinkifiedText.svelte';
	import type { HomeReminder } from '$reports/lib/projects-sessions/hub-home/hubHome.types';
	import {
		reminderNextTime,
		snoozeChoices
	} from '$reports/lib/projects-sessions/hub-home/reminderTimes';

	let {
		reminder,
		title,
		now,
		busy,
		status,
		actions,
		tap,
		change,
		close
	}: {
		reminder: HomeReminder;
		/** The row's short title; the full text is shown below it. */
		title: string;
		now: number;
		busy: boolean;
		status: string;
		/** False once the reminder was marked done or snoozed: only its text and result are shown. */
		actions: boolean;
		/** Marks the reminder done, or snoozes it until the given time. */
		change?: (draft: NewReminderInput | null) => Promise<void>;
		tap: (until?: string) => void;
		close: () => void;
	} = $props();
	let editing = $state(false);
	let cancelling = $state(false);
	let failed = $state(false);
	async function cancelReminder() {
		if (!change || busy) return;
		try {
			await change(null);
			close();
		} catch {
			failed = true;
		}
	}
	const next = $derived(reminderNextTime(reminder, now));
	const facts = $derived(
		[
			['When', next.due ? `Due now · ${next.when}` : next.when],
			['Deadline', next.deadline?.replace(/^Due /, '')],
			['Repeats', reminder.repeats],
			['Project', reminder.project]
		].filter((fact): fact is [string, string] => Boolean(fact[1]))
	);
</script>

{#if editing && change}
	{@const initial = reminderDraft(reminder)}
	<HubNewReminderDialog
		{initial}
		date={initial.date}
		scope={initial.area}
		onSubmit={async (draft) => {
			await change?.(draft);
			close();
		}}
		onClose={() => (editing = false)}
	/>
{:else}
	<Modal isOpen {title} variant="section" onClose={close}>
		<hx-div class="hh-reminder-detail" data-harness-component="reminder-detail">
			<!-- The heading already says it all when the title was not shortened. -->
			{#if reminder.title.trim() !== title}
				<hx-p class="hh-reminder-full"><LinkifiedText text={reminder.title} /></hx-p>
			{/if}
			<DetailList
				rows={facts}
				rowKey={(fact) => fact[0]}
				className="hh-reminder-details"
				grouped={false}
			>
				{#snippet label(fact: [string, string])}{fact[0]}{/snippet}
				{#snippet children(fact: [string, string])}{fact[1]}{/snippet}
			</DetailList>
			{#if actions}
				<hx-button
					type="button"
					class="po-action hh-primary hh-reminder-done"
					disabled={busy}
					onclick={() => tap()}>Done</hx-button
				>
				<hx-div class="hh-reminder-snooze" role="group" aria-labelledby="hh-reminder-snooze-title">
					<hx-h3 class="hh-reminder-kicker" id="hh-reminder-snooze-title">Snooze until</hx-h3>
					<hx-div class="hh-reminder-choices">
						{#each snoozeChoices(now) as choice (choice.label)}
							<hx-button
								type="button"
								class="po-action"
								disabled={busy}
								onclick={() => tap(choice.until)}>{choice.label}</hx-button
							>
						{/each}
					</hx-div>
				</hx-div>
			{/if}
			{#if actions && change && reminder.editable}
				{#if cancelling}
					<hx-p>Cancel this reminder{reminder.repeats ? ' and all future repeats' : ''}?</hx-p>
					<hx-button
						class="po-action"
						type="button"
						disabled={busy}
						onclick={() => (cancelling = false)}>Keep reminder</hx-button
					>
					<hx-button class="po-action" type="button" disabled={busy} onclick={cancelReminder}
						>Confirm cancellation</hx-button
					>
					{#if failed}<hx-p role="alert">Cancellation not confirmed. Refresh the schedule.</hx-p
						>{/if}
				{:else}
					<hx-button
						class="po-action"
						type="button"
						disabled={busy}
						onclick={() => (editing = true)}>Edit reminder</hx-button
					>
					<hx-button
						class="po-action"
						type="button"
						disabled={busy}
						onclick={() => (cancelling = true)}>Cancel reminder</hx-button
					>
				{/if}
			{/if}
			{#if status}<hx-p class="hh-reminder-status" role="status">{status}</hx-p>{/if}
		</hx-div>
	</Modal>
{/if}
