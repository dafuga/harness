<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = {
		label: 'Work',
		count: '7 · 2 due now',
		moreLabel: 'Show 3 more',
		rows: [
			{
				title: 'Run the weekly approvals',
				due: 'Due now',
				meta: 'Atlas · Weekly',
				tone: 'warning' as const,
				doneLabel: 'Mark done',
				snoozeLabel: 'Snooze'
			},
			{
				title: 'Check the Birch payment balance',
				due: 'Due now',
				meta: 'Birch · Daily',
				tone: 'warning' as const,
				doneLabel: 'Mark done',
				snoozeLabel: 'Snooze'
			},
			{
				title: 'Renew the Cedar test build',
				due: 'Today 18:00',
				meta: 'Cedar',
				tone: 'info' as const,
				doneLabel: 'Mark done',
				snoozeLabel: 'Snooze'
			},
			{
				title: 'Review the Delta store listing',
				due: 'Tomorrow 09:00',
				meta: 'Delta',
				tone: 'info' as const,
				doneLabel: 'Mark done',
				snoozeLabel: 'Snooze'
			},
			{
				title: 'Send the Atlas invoice',
				due: 'Wed 2 Dec',
				meta: 'Atlas · Monthly',
				tone: 'grey' as const,
				doneLabel: 'Mark done',
				snoozeLabel: 'Snooze'
			},
			{
				title: 'Rotate the Birch signing key',
				due: 'Fri 4 Dec',
				meta: 'Birch · Due Mon 7 Dec',
				tone: 'grey' as const,
				doneLabel: 'Mark done',
				snoozeLabel: 'Snooze'
			},
			{
				title: 'Plan the Cedar January release',
				due: 'Mon 7 Dec',
				meta: 'Cedar',
				tone: 'grey' as const,
				doneLabel: 'Mark done',
				snoozeLabel: 'Snooze'
			}
		]
	};
</script>

<script lang="ts">
	import SectionHeading from '../shared-primitives/SectionHeading.svelte';
	import ReminderList from '../shared-primitives/ReminderList.svelte';

	let {
		label,
		count,
		rows,
		moreLabel
	}: {
		label: string;
		count: string;
		rows: {
			title: string;
			due: string;
			meta: string;
			tone: 'warning' | 'info' | 'grey';
			doneLabel: string;
			snoozeLabel: string;
		}[];
		moreLabel: string;
	} = $props();

	let expanded = $state(false);
</script>

<hx-section
	class="work-reminders"
	class:expanded
	data-harness-component="hub-reminders-work-reminders-section"
>
	<SectionHeading {label} {count} variant="bar" />
	<ReminderList {rows} moreLabel={null} />
	{#if !expanded}
		<hx-button type="button" class="work-reminders-more" onclick={() => (expanded = true)}
			>{moreLabel}</hx-button
		>
	{/if}
</hx-section>

<style>
	.work-reminders {
		box-sizing: border-box;
		display: block;
		width: 100%;
		max-width: 580px;
		margin: 0;
		padding: 0;
		border: 1px solid var(--hx-color-border-strong);
		border-radius: 8px;
		background: var(--hx-color-surface);
		overflow: hidden;
	}

	/* The header bar already draws the rule under itself; the list must not add a second one. */
	.work-reminders :global(.reminder-list-wrap) {
		border-top: 0;
	}

	/* The design gives each row no background of its own: the card surface shows behind it. */
	.work-reminders :global(.reminder-row) {
		background: transparent;
	}

	.work-reminders-more {
		display: none;
	}

	@media (max-width: 600px) {
		.work-reminders {
			max-width: none;
		}

		.work-reminders :global([data-variant='bar']) {
			padding: 12px 16px;
		}

		.work-reminders :global([data-variant='bar'] h2) {
			font-size: 16px;
			font-weight: 600;
			line-height: 20.8px;
		}

		.work-reminders :global([data-variant='bar'] .section-count) {
			font-size: 14px;
			font-weight: 400;
			line-height: 19.6px;
		}

		.work-reminders :global(.reminder-row) {
			height: auto;
			min-height: 57px;
			padding: 11px 8px 11px 16px;
		}

		.work-reminders :global(.reminder-row-title) {
			overflow: visible;
			text-overflow: clip;
			font-size: 15px;
			font-weight: 400;
			line-height: 18px;
			white-space: normal;
		}

		.work-reminders :global(.reminder-row-due .status-chip) {
			font-size: 13px;
			font-weight: 500;
			line-height: 13px;
		}

		.work-reminders :global(.reminder-row-source) {
			overflow: visible;
			text-overflow: clip;
			font-size: 13px;
			font-weight: 400;
			line-height: 18.2px;
			white-space: normal;
		}

		.work-reminders:not(.expanded) :global(.reminder-list-item:nth-child(n + 5)) {
			display: none;
		}

		/* The phone artboard draws its row controls as 44px circles, not the desktop's 30px. */
		.work-reminders :global(.reminder-row-action-button-tile),
		.work-reminders :global(.reminder-row-snooze-tile) {
			width: 44px;
			height: 44px;
		}

		.work-reminders-more {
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
			font-size: 13px;
			text-align: left;
			cursor: pointer;
		}
	}
</style>
