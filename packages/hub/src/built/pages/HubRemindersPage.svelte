<!-- @harness-uid u_pyohjmlof2 -->
<script lang="ts">
	import HubRemindersPageTitle from '../components/planning-collaboration/HubRemindersPageTitle.svelte';
	import HubRemindersAttentionChips from '../components/planning-collaboration/HubRemindersAttentionChips.svelte';
	import HubRemindersSummaryAndNewReminderAction from '../components/planning-collaboration/HubRemindersSummaryAndNewReminderAction.svelte';
	import HubRemindersWorkReminders from '../components/planning-collaboration/HubRemindersWorkReminders.svelte';
	import HubRemindersPersonalReminders from '../components/planning-collaboration/HubRemindersPersonalReminders.svelte';
	import HubRemindersHelperText from '../components/planning-collaboration/HubRemindersHelperText.svelte';

	import type { HubRemindersPageProps } from './HubRemindersPage.types';

	// Hand edit: the design's sample constants became props, filled by the Hub adapter.
	let {
		pageTitle = 'Reminders',
		desktopChips,
		phoneChips,
		summary,
		newReminderLabel = 'New reminder',
		doneLabel = 'Done',
		snoozeLabel = 'Snooze',
		work,
		personal,
		helperText,
		onNewReminder
	}: HubRemindersPageProps = $props();
</script>

<div class="reminders-page">
	<div class="page-header">
		<div class="title-slot">
			<HubRemindersPageTitle title={pageTitle} />
		</div>
		<div class="desktop-only">
			<HubRemindersAttentionChips chips={desktopChips} />
		</div>
		<div class="phone-only phone-chips">
			<HubRemindersAttentionChips chips={phoneChips} />
		</div>
	</div>

	<div class="summary-row">
		<HubRemindersSummaryAndNewReminderAction {summary} {newReminderLabel} {onNewReminder} />
	</div>

	<div class="groups">
		<HubRemindersWorkReminders
			heading={work.heading}
			count={work.count}
			{doneLabel}
			{snoozeLabel}
			rows={work.rows}
			emptyText={work.emptyText}
		/>
		<HubRemindersPersonalReminders
			groupLabel={personal.heading}
			count={personal.count}
			{doneLabel}
			{snoozeLabel}
			rows={personal.rows}
			emptyText={personal.emptyText}
		/>
	</div>

	<div class="desktop-only">
		<HubRemindersHelperText text={helperText} />
	</div>
</div>

<style>
	.reminders-page {
		display: flex;
		flex-direction: column;
		gap: var(--hx-space-16);
		box-sizing: border-box;
		width: 100%;
		min-width: 0;
		max-width: 100%;
		padding: var(--hx-space-24);
		overflow-x: hidden;
		color: var(--hx-color-text);
	}

	.page-header {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--hx-space-12);
		min-width: 0;
	}

	.summary-row {
		min-width: 0;
	}

	.groups {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: var(--hx-space-24);
		min-width: 0;
	}

	.groups > :global(*),
	.page-header > div {
		min-width: 0;
		max-width: 100%;
	}

	.phone-only {
		display: none;
	}

	@media (max-width: 600px) {
		.reminders-page {
			padding: var(--hx-space-16);
		}

		.desktop-only {
			display: none;
		}

		.phone-only {
			display: block;
		}

		.page-header {
			flex-wrap: nowrap;
		}

		.title-slot {
			flex: 0 1 auto;
		}

		.phone-only.phone-chips {
			flex: 0 0 auto;
			margin-left: auto;
		}

		.groups {
			grid-template-columns: minmax(0, 1fr);
		}
	}
</style>
