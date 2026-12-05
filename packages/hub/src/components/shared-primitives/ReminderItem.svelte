<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_fl4nr7lr3s -->
<script module lang="ts">
	export const example = {
		title: 'Run the weekly approvals',
		href: '/reminders/weekly-approvals',
		timing: 'Due now',
		source: 'Atlas · Weekly'
	};
</script>

<script lang="ts">
	import IconActionButton from './IconActionButton.svelte';

	let {
		title,
		href,
		timing,
		source,
		onsnooze,
		ondone
	}: {
		title: string;
		href: string;
		timing: string;
		source: string;
		onsnooze?: (event: MouseEvent) => void;
		ondone?: (event: MouseEvent) => void;
	} = $props();
</script>

<hx-div class="reminder-item" data-harness-component="reminder-item">
	<hx-div class="reminder-main">
		<hx-div class="reminder-title">
			<hx-a class="reminder-link" {href}>{title}</hx-a>
		</hx-div>
		<hx-div class="reminder-meta">
			<hx-span class="reminder-timing">{timing}</hx-span>
			<hx-span class="reminder-source">{source}</hx-span>
		</hx-div>
	</hx-div>
	<hx-div class="reminder-actions">
		<IconActionButton label="Mark done" onclick={ondone} />
		<IconActionButton snooze label="Snooze" onclick={onsnooze} />
	</hx-div>
</hx-div>

<style>
	.reminder-item {
		box-sizing: border-box;
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--hx-space-16);
		width: 100%;
		max-width: 569px;
		height: 61px;
		padding: 0 var(--hx-space-16);
		border-bottom: var(--hx-border-thin) solid var(--hx-color-surface-card-line);
		border-radius: 0;
		background: var(--hx-color-surface);
	}

	.reminder-main {
		display: flex;
		flex-direction: column;
		gap: var(--hx-space-6);
		min-width: 0;
	}

	.reminder-title,
	.reminder-meta {
		display: flex;
		align-items: center;
		gap: var(--hx-space-8);
		min-width: 0;
	}

	.reminder-link {
		color: var(--hx-color-text);
		font-size: var(--hx-type-size-compact);
		font-weight: 400;
		line-height: 18px;
		text-decoration: none;
		white-space: nowrap;
	}

	.reminder-timing {
		box-sizing: border-box;
		display: inline-flex;
		align-items: center;
		height: 18px;
		padding: 0 var(--hx-space-6);
		border: var(--hx-border-thin) solid var(--hx-color-warning-line);
		border-radius: var(--hx-radius-xsmall);
		background: var(--hx-color-primary-soft);
		color: var(--hx-color-text);
		font-size: var(--hx-type-size-2xs);
		font-weight: 400;
		line-height: 16px;
		white-space: nowrap;
	}

	.reminder-source {
		color: var(--hx-color-text-muted);
		font-size: var(--hx-type-size-2xs);
		font-weight: 400;
		line-height: 18px;
		white-space: nowrap;
	}

	.reminder-actions {
		display: flex;
		align-items: center;
		gap: var(--hx-space-14);
		flex: none;
	}
</style>
