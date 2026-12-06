<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = {
		title: 'Run the weekly approvals',
		due: 'Due now',
		meta: 'Atlas · Weekly',
		doneLabel: 'Mark done',
		snoozeLabel: 'Snooze'
	};

	export const examples = {
		HubRemindersPage: { ...example, size: 'compact' as const }
	};
</script>

<script lang="ts">
	import StatusChip from './StatusChip.svelte';
	import ReminderRowActionButton from './ReminderRowActionButton.svelte';

	let {
		title,
		due,
		meta,
		doneLabel,
		snoozeLabel,
		size = 'default'
	}: {
		title: string;
		due: string;
		meta: string;
		doneLabel: string;
		snoozeLabel: string;
		size?: 'default' | 'compact';
	} = $props();

	let compact = $derived(size === 'compact');
</script>

<hx-div class="reminder-row" class:compact data-harness-component="reminder-row">
	<hx-div class="reminder-row-text">
		<hx-span class="reminder-row-title">{title}</hx-span>
		<hx-div class="reminder-row-meta">
			<hx-div class="reminder-row-due">
				<StatusChip text={due} />
			</hx-div>
			<hx-span class="reminder-row-source">{meta}</hx-span>
		</hx-div>
	</hx-div>
	<hx-div class="reminder-row-actions">
		<ReminderRowActionButton label={doneLabel} {size} />
		<hx-button type="button" class="reminder-row-snooze" aria-label={snoozeLabel}>
			<hx-span class="reminder-row-snooze-tile">
				<hx-svg
					class="reminder-row-snooze-icon"
					viewBox="0 0 24 24"
					fill="none"
					stroke="currentColor"
					stroke-width="2"
					stroke-linecap="round"
					stroke-linejoin="round"
					aria-hidden="true"
					focusable="false"
				>
					<hx-svg-circle cx="12" cy="12" r="8"></hx-svg-circle>
					<hx-svg-path d="M12 8v4h3"></hx-svg-path>
				</hx-svg>
			</hx-span>
		</hx-button>
	</hx-div>
</hx-div>

<style>
	.reminder-row {
		box-sizing: border-box;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 8px;
		width: 100%;
		height: 57px;
		margin: 0;
		padding: 6px 8px 6px 16px;
		border: 0;
		border-bottom: 1px solid var(--hx-color-border);
		border-radius: 0;
		background: var(--hx-color-surface);
	}

	.reminder-row-text {
		box-sizing: border-box;
		display: flex;
		flex: 1 1 auto;
		flex-direction: column;
		justify-content: center;
		gap: 4px;
		min-width: 0;
	}

	.reminder-row-title {
		display: block;
		overflow: hidden;
		text-overflow: ellipsis;
		margin: 0;
		color: var(--hx-color-text);
		font-size: 12px;
		font-weight: 600;
		letter-spacing: normal;
		line-height: 16.8px;
		white-space: nowrap;
	}

	.reminder-row-meta {
		display: flex;
		align-items: center;
		gap: 6px;
		min-width: 0;
	}

	.reminder-row-due {
		display: inline-flex;
		flex: 0 0 auto;
	}

	.reminder-row-due :global(.status-chip) {
		box-sizing: border-box;
		width: auto;
		min-width: 56px;
		height: 18px;
		padding: 1px 6px;
		border: 1px solid var(--hx-color-border);
		border-radius: 3px;
		background: var(--hx-color-warning-soft);
		color: var(--hx-color-chip-grey-text);
		font-size: 10px;
		font-weight: 400;
		letter-spacing: normal;
		line-height: 14px;
	}

	.reminder-row-source {
		display: block;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		margin: 0;
		color: var(--hx-color-text-muted);
		font-size: 10px;
		font-weight: 400;
		letter-spacing: normal;
		line-height: 14px;
		white-space: nowrap;
	}

	.reminder-row-actions {
		box-sizing: border-box;
		display: flex;
		align-items: center;
		flex: 0 0 auto;
		margin: 0;
		padding: 0;
	}

	.reminder-row-snooze {
		box-sizing: border-box;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		flex: 0 0 auto;
		width: 48px;
		height: 48px;
		min-width: 48px;
		min-height: 48px;
		margin: 0;
		padding: 0;
		border: 0;
		background: transparent;
		cursor: pointer;
	}

	.reminder-row-snooze-tile {
		box-sizing: border-box;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 30px;
		height: 30px;
		border: 1px solid var(--hx-color-chip-grey-text);
		border-radius: 999px;
		background: transparent;
	}

	.reminder-row-snooze-icon {
		display: block;
		width: 16px;
		height: 16px;
		margin: 0;
		padding: 0;
		color: var(--hx-color-chip-grey-text);
	}

	/* Compact (HubRemindersPage): the meta line is one 10px muted line; the clock action is 44 by 45. */
	.reminder-row.compact .reminder-row-meta {
		color: var(--hx-color-text-muted);
		font-size: 10px;
		font-weight: 400;
		letter-spacing: normal;
		line-height: 14px;
	}

	.reminder-row.compact .reminder-row-snooze {
		width: 44px;
		height: 45px;
		min-width: 44px;
		min-height: 45px;
	}
</style>
