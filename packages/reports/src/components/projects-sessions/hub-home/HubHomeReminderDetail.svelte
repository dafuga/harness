<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<!-- @harness-uid u_mwajtmegd7 -->
<script lang="ts">
	import Modal from '$reports/components/Modal.svelte';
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
		tap: (until?: string) => void;
		close: () => void;
	} = $props();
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

<Modal isOpen {title} variant="section" onClose={close}>
	<hx-div class="hh-reminder-detail" data-harness-component="reminder-detail">
		<!-- The heading already says it all when the title was not shortened. -->
		{#if reminder.title.trim() !== title}
			<hx-p class="hh-reminder-full"><LinkifiedText text={reminder.title} /></hx-p>
		{/if}
		<DetailList rows={facts} rowKey={(fact) => fact[0]} className="hh-reminder-details" grouped={false}>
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
		{#if status}<hx-p class="hh-reminder-status" role="status">{status}</hx-p>{/if}
	</hx-div>
</Modal>
