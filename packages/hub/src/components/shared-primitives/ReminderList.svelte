<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_j2ew7oklys -->
<script module lang="ts">
	export const example = {
		items: [
			{
				title: 'Run the weekly approvals',
				href: '/reminders/weekly-approvals',
				timing: 'Due now',
				source: 'Atlas · Weekly'
			},
			{
				title: 'Check the Birch payment balance',
				href: '/reminders/birch-balance',
				timing: 'Due now',
				source: 'Birch · Daily'
			},
			{
				title: 'Renew the Cedar test build',
				href: '/reminders/cedar-build',
				timing: 'Today 18:00',
				source: 'Cedar'
			},
			{
				title: 'Review the Delta store listing',
				href: '/reminders/delta-listing',
				timing: 'Tomorrow 09:00',
				source: 'Delta'
			},
			{
				title: 'Send the Atlas invoice',
				href: '/reminders/atlas-invoice',
				timing: 'Wed 2 Dec',
				source: 'Atlas · Monthly'
			},
			{
				title: 'Rotate the Birch signing key',
				href: '/reminders/birch-signing-key',
				timing: 'Fri 4 Dec',
				source: 'Birch · Due Mon 7 Dec'
			},
			{
				title: 'Plan the Cedar January release',
				href: '/reminders/cedar-release',
				timing: 'Mon 7 Dec',
				source: 'Cedar'
			}
		]
	};
</script>

<script lang="ts">
	import ReminderItem from './ReminderItem.svelte';

	let {
		items,
		onsnooze,
		ondone
	}: {
		items: Array<{ title: string; href: string; timing: string; source: string }>;
		onsnooze?: (index: number, event: MouseEvent) => void;
		ondone?: (index: number, event: MouseEvent) => void;
	} = $props();

	/** How soon a timing label falls due: drives the pill colour in the design. */
	const toneOf = (timing: string) => {
		if (timing === 'Due now') return 'due';
		if (/^(Today|Tomorrow)\b/.test(timing)) return 'soon';
		return 'later';
	};
</script>

<hx-ul class="reminder-list" data-harness-component="reminder-list">
	{#each items as item, index}
		<hx-li class="reminder-entry" data-tone={toneOf(item.timing)}>
			<ReminderItem
				title={item.title}
				href={item.href}
				timing={item.timing}
				source={item.source}
				onsnooze={(event: MouseEvent) => onsnooze?.(index, event)}
				ondone={(event: MouseEvent) => ondone?.(index, event)}
			/>
		</hx-li>
	{/each}
</hx-ul>

<style>
	.reminder-list {
		box-sizing: border-box;
		width: 568px;
		max-width: 100%;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.reminder-entry {
		display: block;
		margin: 0;
		padding: 0;
	}

	/* The design colours a timing pill by how soon it falls due. */
	.reminder-entry[data-tone='soon'] :global(.reminder-timing) {
		background: var(--hx-color-info-soft);
		border-color: var(--hx-color-info-line);
	}

	.reminder-entry[data-tone='later'] :global(.reminder-timing) {
		background: var(--hx-color-surface-raised);
		border-color: var(--hx-color-border-strong);
	}

	/* The crop has a hairline between entries but none under the last one. */
	.reminder-entry:last-child :global(.reminder-item) {
		border-bottom: 0;
	}
</style>
