<!-- @harness-uid u_js5sg72rb4 -->
<script module lang="ts">
	/** Example rows that reproduce the design crop: seven reminders in one group. */
	export const example = {
		rows: [
			{
				title: 'Run the weekly approvals',
				dueLabel: 'Due now',
				tagText: 'Atlas · Weekly',
				doneLabel: 'Mark done',
				snoozeLabel: 'Snooze reminder'
			},
			{
				title: 'Check the Birch payment balance',
				dueLabel: 'Due now',
				tagText: 'Birch · Daily',
				doneLabel: 'Mark done',
				snoozeLabel: 'Snooze reminder'
			},
			{
				title: 'Renew the Cedar test build',
				dueLabel: 'Today 18:00',
				tagText: 'Cedar',
				doneLabel: 'Mark done',
				snoozeLabel: 'Snooze reminder'
			},
			{
				title: 'Review the Delta store listing',
				dueLabel: 'Tomorrow 09:00',
				tagText: 'Delta',
				doneLabel: 'Mark done',
				snoozeLabel: 'Snooze reminder'
			},
			{
				title: 'Send the Atlas invoice',
				dueLabel: 'Wed 2 Dec',
				tagText: 'Atlas · Monthly',
				doneLabel: 'Mark done',
				snoozeLabel: 'Snooze reminder'
			},
			{
				title: 'Rotate the Birch signing key',
				dueLabel: 'Fri 4 Dec',
				tagText: 'Birch · Due Mon 7 Dec',
				doneLabel: 'Mark done',
				snoozeLabel: 'Snooze reminder'
			},
			{
				title: 'Plan the Cedar January release',
				dueLabel: 'Mon 7 Dec',
				tagText: 'Cedar',
				doneLabel: 'Mark done',
				snoozeLabel: 'Snooze reminder'
			}
		]
	};
</script>

<script lang="ts">
	import ReminderRow from './ReminderRow.svelte';

	/**
	 * Vertical stack of reminder rows inside a group card, below the group heading.
	 * Each row carries its own title, due label, tag and action labels from the parent.
	 */
	let {
		rows
	}: {
		rows: {
			title: string;
			dueLabel: string;
			tagText: string;
			doneLabel: string;
			snoozeLabel: string;
			showActions?: boolean;
			onOpen?: (event: MouseEvent) => void;
			onDone?: (event: MouseEvent) => void;
			onSnooze?: (event: MouseEvent) => void;
		}[];
	} = $props();
</script>

<ul class="reminder-list">
	{#each rows as row, index (index)}
		<li class="reminder-list-item">
			<ReminderRow
				title={row.title}
				dueLabel={row.dueLabel}
				tagText={row.tagText}
				doneLabel={row.doneLabel}
				snoozeLabel={row.snoozeLabel}
				showActions={row.showActions}
				onOpen={row.onOpen}
				onDone={row.onDone}
				onSnooze={row.onSnooze}
			/>
		</li>
	{/each}
</ul>

<style>
	.reminder-list {
		display: flex;
		flex-direction: column;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.reminder-list-item {
		margin: 0;
		padding: 0;
	}
</style>
