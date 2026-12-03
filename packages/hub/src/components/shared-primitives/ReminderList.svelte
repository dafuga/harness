<script module lang="ts">
	// Example data reproducing the design crop: seven reminder rows in one list.
	// tone is the state of each due label: 'warning' (due now), 'info' (later
	// today or tomorrow) or 'neutral' (a dated reminder).
	export type ReminderListRow = {
		title: string;
		dueLabel: string;
		tagLabel: string;
		doneLabel: string;
		snoozeLabel: string;
		tone: 'warning' | 'info' | 'neutral';
	};

	export const example: { rows: ReminderListRow[] } = {
		rows: [
			{
				title: 'Run the weekly approvals',
				dueLabel: 'Due now',
				tagLabel: 'Atlas · Weekly',
				doneLabel: 'Mark done',
				snoozeLabel: 'Snooze reminder',
				tone: 'warning'
			},
			{
				title: 'Check the Birch payment balance',
				dueLabel: 'Due now',
				tagLabel: 'Birch · Daily',
				doneLabel: 'Mark done',
				snoozeLabel: 'Snooze reminder',
				tone: 'warning'
			},
			{
				title: 'Renew the Cedar test build',
				dueLabel: 'Today 18:00',
				tagLabel: 'Cedar',
				doneLabel: 'Mark done',
				snoozeLabel: 'Snooze reminder',
				tone: 'info'
			},
			{
				title: 'Review the Delta store listing',
				dueLabel: 'Tomorrow 09:00',
				tagLabel: 'Delta',
				doneLabel: 'Mark done',
				snoozeLabel: 'Snooze reminder',
				tone: 'info'
			},
			{
				title: 'Send the Atlas invoice',
				dueLabel: 'Wed 2 Dec',
				tagLabel: 'Atlas · Monthly',
				doneLabel: 'Mark done',
				snoozeLabel: 'Snooze reminder',
				tone: 'neutral'
			},
			{
				title: 'Rotate the Birch signing key',
				dueLabel: 'Fri 4 Dec',
				tagLabel: 'Birch · Due Mon 7 Dec',
				doneLabel: 'Mark done',
				snoozeLabel: 'Snooze reminder',
				tone: 'neutral'
			},
			{
				title: 'Plan the Cedar January release',
				dueLabel: 'Mon 7 Dec',
				tagLabel: 'Cedar',
				doneLabel: 'Mark done',
				snoozeLabel: 'Snooze reminder',
				tone: 'neutral'
			}
		]
	};
</script>

<script lang="ts">
	import ReminderRow from './ReminderRow.svelte';

	let { rows }: { rows: ReminderListRow[] } = $props();
</script>

<div class="reminder-list">
	{#each rows as row, index (index)}
		<div class="reminder-item tone-{row.tone}">
			<ReminderRow
				title={row.title}
				dueLabel={row.dueLabel}
				tagLabel={row.tagLabel}
				doneLabel={row.doneLabel}
				snoozeLabel={row.snoozeLabel}
			/>
		</div>
	{/each}
</div>

<style>
	.reminder-list {
		display: flex;
		flex-direction: column;
		overflow: hidden;
		border: 1px solid var(--hx-color-border);
		border-radius: 8px;
		background: var(--hx-color-surface);
	}

	.reminder-item {
		display: block;
		min-width: 0;
	}

	.reminder-item:last-child :global(.reminder-row) {
		border-bottom: none;
	}

	/* ReminderRow draws every due label alike; the design sets the pill size
	   and colour by state, so the list overrides them per row. */
	.reminder-item :global(.due-label) {
		font-size: 11px;
	}

	.tone-warning :global(.due-label) {
		background: var(--hx-color-warning-soft);
		border-color: var(--hx-color-warning-line);
		color: var(--hx-color-warning);
	}

	.tone-info :global(.due-label) {
		background: var(--hx-color-info-soft);
		border-color: var(--hx-color-info-line);
		color: var(--hx-color-info);
	}

	.tone-neutral :global(.due-label) {
		background: var(--hx-color-surface-raised);
		border-color: var(--hx-color-border);
		color: var(--hx-color-text-muted);
	}
</style>
