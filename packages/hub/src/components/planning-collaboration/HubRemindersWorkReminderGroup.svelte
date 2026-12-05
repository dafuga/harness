<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_z7yvcvzx2x -->
<script module lang="ts">
	export const example = {
		name: 'Work',
		count: '7 · 2 due now',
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
	import GroupHeading from '../shared-primitives/GroupHeading.svelte';
	import ReminderList from '../shared-primitives/ReminderList.svelte';

	let {
		name,
		count,
		items,
		onsnooze,
		ondone
	}: {
		name: string;
		count: string;
		items: Array<{ title: string; href: string; timing: string; source: string }>;
		onsnooze?: (index: number, event: MouseEvent) => void;
		ondone?: (index: number, event: MouseEvent) => void;
	} = $props();
</script>

<hx-section
	class="work-reminder-group"
	aria-label={name}
	data-harness-component="hub-reminders-work-reminder-group"
>
	<GroupHeading {name} {count} />
	<hx-div class="work-reminder-rows">
		<ReminderList {items} {onsnooze} {ondone} />
	</hx-div>
</hx-section>

<style>
	.work-reminder-group {
		box-sizing: border-box;
		width: 571px;
		max-width: 100%;
		margin: 0;
		padding: 0;
		background: var(--hx-color-surface);
		border: 1px solid var(--hx-color-surface-card-line);
		border-radius: var(--hx-radius-small);
		overflow: hidden;
	}

	.work-reminder-rows {
		box-sizing: border-box;
		margin: 0;
		padding: 0;
	}

	/* At phone widths the artboard keeps the first four reminders and leaves the rest out. */
	@media (max-width: 600px) {
		.work-reminder-group {
			width: 100%;
		}

		.work-reminder-rows :global(.reminder-entry:nth-child(n + 5)) {
			display: none;
		}
	}
</style>
