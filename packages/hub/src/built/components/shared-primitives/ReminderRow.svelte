<!-- @harness-uid u_skcf5g22v4 -->
<script module lang="ts">
	/** Example values that reproduce the design crop: one reminder with a due label and a tag. */
	export const example = {
		title: 'Run the weekly approvals',
		dueLabel: 'Due now',
		tagText: 'Atlas · Weekly',
		doneLabel: 'Mark done',
		snoozeLabel: 'Snooze reminder'
	};
</script>

<script lang="ts">
	import IconAction from './IconAction.svelte';
	import ReminderMetaTag from './ReminderMetaTag.svelte';

	/**
	 * One repeated item in a reminder list: the title, a meta line with a due label and
	 * a tag, and two icon-only actions. Every text and label is passed in by the parent.
	 */
	let {
		title,
		dueLabel,
		tagText,
		doneLabel,
		snoozeLabel,
		showActions = true,
		onOpen,
		onDone,
		onSnooze
	}: {
		title: string;
		dueLabel: string;
		tagText: string;
		doneLabel: string;
		snoozeLabel: string;
		showActions?: boolean;
		onOpen?: (event: MouseEvent) => void;
		onDone?: (event: MouseEvent) => void;
		onSnooze?: (event: MouseEvent) => void;
	} = $props();
</script>

<article class="reminder-row">
	<div class="reminder-row-body">
		<h3 class="reminder-row-title">
			{#if onOpen}<button
					type="button"
					class="reminder-row-open"
					aria-haspopup="dialog"
					onclick={onOpen}>{title}</button
				>{:else}{title}{/if}
		</h3>
		<p class="reminder-row-meta">
			<span class="reminder-row-due">{dueLabel}</span>
			<ReminderMetaTag text={tagText} />
		</p>
	</div>
	{#if showActions}
		<div class="reminder-row-actions">
			<IconAction label={doneLabel} onclick={onDone} />
			<IconAction label={snoozeLabel} onclick={onSnooze} />
		</div>
	{/if}
</article>

<style>
	.reminder-row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--hx-space-12);
		box-sizing: border-box;
		padding: var(--hx-space-12) var(--hx-space-16);
		border-bottom: var(--hx-border-thin) solid var(--hx-color-border);
		background: var(--hx-color-surface);
		color: var(--hx-color-text);
	}

	.reminder-row-body {
		display: flex;
		flex-direction: column;
		gap: var(--hx-space-6);
		min-width: 0;
	}

	.reminder-row-title {
		margin: 0;
		font-size: var(--hx-type-size-sm);
		font-weight: var(--hx-style-weight-semibold);
		line-height: var(--hx-style-leading-tight);
		color: var(--hx-color-text);
	}

	.reminder-row-open {
		padding: 0;
		border: 0;
		background: none;
		color: inherit;
		font: inherit;
		text-align: left;
		cursor: pointer;
	}

	.reminder-row-meta {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--hx-space-8);
		margin: 0;
		color: var(--hx-color-text-muted);
	}

	.reminder-row-due {
		display: inline-block;
		padding: var(--hx-space-2) var(--hx-space-8);
		border: var(--hx-border-thin) solid var(--hx-color-warning-line);
		border-radius: var(--hx-radius-pill);
		background: var(--hx-color-warning-soft);
		color: var(--hx-color-text);
		font-size: var(--hx-type-size-xs);
		line-height: var(--hx-style-leading-compact);
		white-space: nowrap;
	}

	.reminder-row-actions {
		display: flex;
		flex-shrink: 0;
		align-items: center;
		gap: var(--hx-space-8);
	}
</style>
