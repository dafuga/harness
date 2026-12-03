<script module lang="ts">
	// Example data reproducing the design crop: one reminder row with a due
	// label, a tag and two icon-only actions.
	export const example = {
		title: 'Run the weekly approvals',
		dueLabel: 'Due now',
		tagLabel: 'Atlas · Weekly',
		doneLabel: 'Mark done',
		snoozeLabel: 'Snooze reminder'
	};
</script>

<script lang="ts">
	import IconAction from './IconAction.svelte';
	import ReminderMetaTag from './ReminderMetaTag.svelte';

	let {
		title,
		dueLabel,
		tagLabel,
		doneLabel,
		snoozeLabel
	}: {
		title: string;
		dueLabel: string;
		tagLabel: string;
		doneLabel: string;
		snoozeLabel: string;
	} = $props();
</script>

<div class="reminder-row">
	<div class="reminder-body">
		<p class="reminder-title">{title}</p>
		<div class="reminder-meta">
			<span class="due-label">{dueLabel}</span>
			<ReminderMetaTag label={tagLabel} />
		</div>
	</div>
	<div class="reminder-actions">
		<IconAction label={doneLabel} />
		<button type="button" class="snooze-action" aria-label={snoozeLabel}>
			<svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
				<circle cx="8" cy="8" r="5.5" />
				<path d="M8 5.2V8l2 1.4" />
			</svg>
		</button>
	</div>
</div>

<style>
	.reminder-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 12px;
		padding: 12px 16px;
		border-bottom: 1px solid var(--hx-color-border);
	}

	.reminder-body {
		display: flex;
		flex-direction: column;
		gap: 4px;
		min-width: 0;
	}

	.reminder-title {
		margin: 0;
		font-size: 13px;
		line-height: 1.4;
		color: var(--hx-color-text);
		white-space: nowrap;
	}

	.reminder-meta {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 8px;
	}

	.due-label {
		display: inline-block;
		padding: 1px 8px;
		border: 1px solid var(--hx-color-primary-line);
		border-radius: 999px;
		background: var(--hx-color-primary-soft);
		font-size: 0.75rem;
		line-height: 1.25;
		color: var(--hx-color-primary);
		white-space: nowrap;
	}

	.reminder-actions {
		display: flex;
		align-items: center;
		gap: 8px;
		flex-shrink: 0;
	}

	.snooze-action {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		box-sizing: border-box;
		width: 32px;
		height: 32px;
		min-width: 32px;
		margin: 0;
		padding: 0;
		border: 1px solid var(--hx-color-border);
		border-radius: 50%;
		background: none;
		color: var(--hx-color-text-muted);
		cursor: pointer;
	}

	.snooze-action svg {
		width: 16px;
		height: 16px;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.5;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
</style>
