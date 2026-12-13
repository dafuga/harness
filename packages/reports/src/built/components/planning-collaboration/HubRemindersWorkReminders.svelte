<!-- @harness-uid u_sot4vec43o -->
<script module lang="ts">
	/** Example values that reproduce the design crop: the Work group with seven reminders. */
	export const example = {
		heading: 'Work',
		count: '7 · 2 due now',
		doneLabel: 'Mark done',
		snoozeLabel: 'Snooze reminder',
		rows: [
			{ title: 'Run the weekly approvals', dueLabel: 'Due now', sourceLabel: 'Atlas · Weekly' },
			{
				title: 'Check the Birch payment balance',
				dueLabel: 'Due now',
				sourceLabel: 'Birch · Daily'
			},
			{ title: 'Renew the Cedar test build', dueLabel: 'Today 18:00', sourceLabel: 'Cedar' },
			{ title: 'Review the Delta store listing', dueLabel: 'Tomorrow 09:00', sourceLabel: 'Delta' },
			{ title: 'Send the Atlas invoice', dueLabel: 'Wed 2 Dec', sourceLabel: 'Atlas · Monthly' },
			{
				title: 'Rotate the Birch signing key',
				dueLabel: 'Fri 4 Dec',
				sourceLabel: 'Birch · Due Mon 7 Dec'
			},
			{ title: 'Plan the Cedar January release', dueLabel: 'Mon 7 Dec', sourceLabel: 'Cedar' }
		]
	};
</script>

<script lang="ts">
	import ReminderGroupCard from '../shared-primitives/ReminderGroupCard.svelte';
	import ReminderList from '../shared-primitives/ReminderList.svelte';
	import SectionHeading from '../shared-primitives/SectionHeading.svelte';

	/**
	 * The Work group of the reminders page: a group header with its count, then one
	 * reminder row per item. Every text, count and label is passed in by the composing part.
	 */
	let {
		heading,
		count,
		doneLabel,
		snoozeLabel,
		rows,
		emptyText
	}: {
		heading: string;
		count: string;
		doneLabel: string;
		snoozeLabel: string;
		rows: {
			title: string;
			dueLabel: string;
			sourceLabel?: string;
			showActions?: boolean;
			onOpen?: (event: MouseEvent) => void;
			onDone?: (event: MouseEvent) => void;
			onSnooze?: (event: MouseEvent) => void;
		}[];
		emptyText?: string;
	} = $props();

	const listRows = $derived(
		rows.map((row) => ({
			title: row.title,
			dueLabel: row.dueLabel,
			tagText: row.sourceLabel ?? '',
			doneLabel,
			snoozeLabel,
			showActions: row.showActions,
			onOpen: row.onOpen,
			onDone: row.onDone,
			onSnooze: row.onSnooze
		}))
	);
</script>

<ReminderGroupCard {heading} {count} rows={[]}>
	<div class="hub-reminders-work-reminders">
		<div class="hub-reminders-work-reminders-heading">
			<SectionHeading title={heading} groups={[count]} />
		</div>
		{#if !rows.length && emptyText}<p class="reminders-empty">{emptyText}</p>{:else}<ReminderList
				rows={listRows}
			/>{/if}
	</div>
</ReminderGroupCard>

<style>
	.hub-reminders-work-reminders {
		box-sizing: border-box;
		min-width: 0;
		max-width: 100%;
	}

	.hub-reminders-work-reminders-heading {
		padding: var(--hx-space-12) var(--hx-space-16);
		border-bottom: var(--hx-border-thin) solid var(--hx-color-border);
	}

	.reminders-empty {
		margin: 0;
		padding: var(--hx-space-12) var(--hx-space-16);
		color: var(--hx-color-text-muted);
		font-size: var(--hx-type-size-sm);
	}
</style>
