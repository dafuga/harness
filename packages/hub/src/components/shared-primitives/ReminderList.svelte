<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = {
		rows: [
			{
				title: 'Run the weekly approvals',
				due: 'Due now',
				meta: 'Atlas · Weekly',
				tone: 'warning',
				doneLabel: 'Mark done',
				snoozeLabel: 'Snooze'
			},
			{
				title: 'Check the Birch payment balance',
				due: 'Due now',
				meta: 'Birch · Daily',
				tone: 'warning',
				doneLabel: 'Mark done',
				snoozeLabel: 'Snooze'
			},
			{
				title: 'Renew the Cedar test build',
				due: 'Today 18:00',
				meta: 'Cedar',
				tone: 'info',
				doneLabel: 'Mark done',
				snoozeLabel: 'Snooze'
			},
			{
				title: 'Review the Delta store listing',
				due: 'Tomorrow 09:00',
				meta: 'Delta',
				tone: 'info',
				doneLabel: 'Mark done',
				snoozeLabel: 'Snooze'
			},
			{
				title: 'Send the Atlas invoice',
				due: 'Wed 2 Dec',
				meta: 'Atlas · Monthly',
				tone: 'grey',
				doneLabel: 'Mark done',
				snoozeLabel: 'Snooze'
			},
			{
				title: 'Rotate the Birch signing key',
				due: 'Fri 4 Dec',
				meta: 'Birch · Due Mon 7 Dec',
				tone: 'grey',
				doneLabel: 'Mark done',
				snoozeLabel: 'Snooze'
			},
			{
				title: 'Plan the Cedar January release',
				due: 'Mon 7 Dec',
				meta: 'Cedar',
				tone: 'grey',
				doneLabel: 'Mark done',
				snoozeLabel: 'Snooze'
			}
		],
		moreLabel: null
	};
</script>

<script lang="ts">
	import ReminderRow from './ReminderRow.svelte';

	let {
		rows,
		moreLabel
	}: {
		rows: {
			title: string;
			due: string;
			meta: string;
			tone: 'warning' | 'info' | 'grey';
			doneLabel: string;
			snoozeLabel: string;
		}[];
		moreLabel: string | null;
	} = $props();
</script>

<hx-div class="reminder-list-wrap" data-harness-component="reminder-list">
	<hx-ul class="reminder-list">
		{#each rows as row}
			<hx-li class="reminder-list-item" data-tone={row.tone}>
				<ReminderRow
					title={row.title}
					due={row.due}
					meta={row.meta}
					doneLabel={row.doneLabel}
					snoozeLabel={row.snoozeLabel}
				/>
			</hx-li>
		{/each}
	</hx-ul>
	{#if moreLabel !== null}
		<hx-button type="button" class="reminder-list-more">{moreLabel}</hx-button>
	{/if}
</hx-div>

<style>
	.reminder-list-wrap {
		box-sizing: border-box;
		display: block;
		width: 100%;
		margin: 0;
		padding: 0;
		border: 0;
		border-top: 1px solid var(--hx-color-border);
		background: transparent;
	}

	.reminder-list {
		box-sizing: border-box;
		display: block;
		margin: 0;
		padding: 0;
		border: 0;
		list-style: none;
		background: transparent;
	}

	.reminder-list-item {
		display: block;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	/* Due-chip tone: the composed row always paints its chip warning-soft, so the list picks the tone. */
	.reminder-list-item[data-tone='info'] :global(.status-chip) {
		background: var(--hx-color-info-soft);
		color: var(--hx-color-info-ink);
	}

	.reminder-list-item[data-tone='grey'] :global(.status-chip) {
		background: var(--hx-color-chip-grey);
	}

	/* The due chip and meta line share one 10px muted line, as the design draws it. */
	.reminder-list-item :global(.reminder-row-meta) {
		color: var(--hx-color-text-muted);
		font-size: 10px;
		font-weight: 400;
		letter-spacing: normal;
		line-height: 14px;
	}

	.reminder-list-more {
		box-sizing: border-box;
		display: flex;
		align-items: center;
		width: 100%;
		min-height: 44px;
		margin: 0;
		padding: 0 16px;
		border: 0;
		background: transparent;
		color: var(--hx-color-text-muted);
		font-size: 12px;
		text-align: left;
		cursor: pointer;
	}
</style>
