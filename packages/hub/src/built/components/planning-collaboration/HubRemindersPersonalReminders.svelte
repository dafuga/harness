<!-- @harness-uid u_abundwgdug -->
<script module lang="ts">
	/** Example data that reproduces the design crop: the Personal group with four reminders. */
	export const example = {
		groupLabel: 'Personal',
		count: '4',
		doneLabel: 'Mark done',
		snoozeLabel: 'Snooze reminder',
		rows: [
			{
				title: 'Call the garage about the service',
				dueLabel: 'Today 17:30',
				sourceLabel: 'Car'
			},
			{
				title: 'Pay the home insurance',
				dueLabel: 'Tomorrow',
				sourceLabel: 'Due Thu 3 Dec'
			},
			{
				title: 'Book the dentist',
				dueLabel: 'Wed 2 Dec',
				sourceLabel: 'Health'
			},
			{
				title: 'Order a birthday present',
				dueLabel: 'Mon 7 Dec',
				sourceLabel: 'Family'
			}
		]
	};
</script>

<script lang="ts">
	// @harness-tier organism
	import ReminderGroupCard from '../shared-primitives/ReminderGroupCard.svelte';
	import ReminderList from '../shared-primitives/ReminderList.svelte';
	import SectionHeading from '../shared-primitives/SectionHeading.svelte';

	/**
	 * The Personal group of the reminders page: a group header with its count, then the
	 * list of reminder rows inside the shared group card. Every label is passed in.
	 */
	let {
		groupLabel,
		count,
		doneLabel,
		snoozeLabel,
		rows,
		emptyText
	}: {
		groupLabel: string;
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
	const cardRows = $derived(
		rows.map((row) => ({
			title: row.title,
			dueLabel: row.dueLabel,
			sourceLabel: row.sourceLabel ?? ''
		}))
	);
</script>

<ReminderGroupCard heading={groupLabel} {count} rows={cardRows}>
	<div class="personal-reminders-head">
		<SectionHeading title={groupLabel} groups={[count]} />
	</div>
	{#if !rows.length && emptyText}<p class="reminders-empty">{emptyText}</p>{:else}<ReminderList
			rows={listRows}
		/>{/if}
</ReminderGroupCard>

<style>
	.personal-reminders-head {
		padding: var(--hx-space-12) var(--hx-space-16);
		border-bottom: var(--hx-border-thin) solid var(--hx-color-border);
	}

	.personal-reminders-head :global(.section-heading__title) {
		font-size: var(--hx-type-size-sm);
	}

	.personal-reminders-head :global(.section-heading__group) {
		color: var(--hx-color-text-muted);
		font-weight: var(--hx-style-weight-regular);
		font-size: var(--hx-type-size-xs);
	}

	.reminders-empty {
		margin: 0;
		padding: var(--hx-space-12) var(--hx-space-16);
		color: var(--hx-color-text-muted);
		font-size: var(--hx-type-size-sm);
	}
</style>
