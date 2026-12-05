<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_wdxi6l7qgg -->
<script module lang="ts">
	export const example = {
		rows: [
			{
				title: 'Approve the Nudge production window',
				meta: 'Nudge · Chief of Staff · Needs you',
				due: 'overdue 20m',
				tone: 'overdue'
			},
			{
				title: 'Nudge real-call tests on staging',
				meta: 'Nudge · Grok Bot · In progress',
				due: 'in 25m',
				tone: 'soon'
			},
			{
				title: 'Replay spoke queues after hub restart',
				meta: 'Tracker · Tracker keeper · In progress',
				due: 'in 1h',
				tone: 'soon'
			},
			{
				title: 'Hub home redesign mockups',
				meta: 'Harness · Harness builder · In progress',
				due: 'in 6h',
				tone: 'later'
			},
			{
				title: 'Morning brief template refresh',
				meta: 'Chief of Staff · Chief of Staff · In progress',
				due: 'tomorrow 07:00',
				tone: 'later'
			},
			{
				title: 'Tunnel health check',
				meta: 'Grok box · Grok Bot · In progress',
				due: 'tomorrow',
				tone: 'later'
			},
			{
				title: 'Signed desktop release pipeline',
				meta: 'Harness · Release bot · Blocked',
				due: 'Mon',
				tone: 'later'
			},
			{
				title: 'Pricing FAQ copy review',
				meta: 'Website · Research · In progress',
				due: 'Mon',
				tone: 'later'
			},
			{
				title: 'Carrier busy retry',
				meta: 'Nudge · Grok Bot · In progress',
				due: 'Tue',
				tone: 'later'
			},
			{
				title: 'Tracker check command',
				meta: 'Tracker · Tracker keeper · In progress',
				due: 'Wed',
				tone: 'later'
			},
			{
				title: 'iOS paired overview checks',
				meta: 'Harness · Harness builder · In progress',
				due: 'Thu',
				tone: 'later'
			}
		]
	} satisfies {
		rows: { title: string; meta: string; due: string; tone: 'overdue' | 'soon' | 'later' }[];
	};
</script>

<script lang="ts">
	import WorkItemRow from './WorkItemRow.svelte';

	let {
		rows
	}: {
		rows: { title: string; meta: string; due: string; tone: 'overdue' | 'soon' | 'later' }[];
	} = $props();
</script>

<hx-div data-harness-component="work-item-list" class="work-item-list">
	<hx-ul class="work-item-list-rows">
		{#each rows as row, index (index)}
			<hx-li class="work-item-list-item tone-{row.tone}">
				<WorkItemRow title={row.title} meta={row.meta} due={row.due} />
			</hx-li>
		{/each}
	</hx-ul>
</hx-div>

<style>
	.work-item-list {
		display: block;
		box-sizing: border-box;
		width: 638px;
		max-width: 100%;
		margin: 0;
		padding: 0;
		border: 1px solid var(--hx-color-surface-card-line);
		border-radius: 10px;
		background: var(--hx-color-surface-card);
		overflow: hidden;
	}

	.work-item-list-rows {
		display: block;
		box-sizing: border-box;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.work-item-list-item {
		display: block;
		box-sizing: border-box;
		margin: 0;
		padding: 0;
	}

	/* The due badge's tone follows each row's caller-supplied tone. */
	.work-item-list-item :global([data-harness-component='due-time-badge']) {
		min-width: 0;
		background: var(--hx-color-chip-grey);
		color: var(--hx-color-text-paused);
	}

	.work-item-list-item.tone-soon :global([data-harness-component='due-time-badge']) {
		background: var(--hx-color-primary-soft);
		color: var(--hx-color-primary-ink);
	}

	.work-item-list-item.tone-overdue :global([data-harness-component='due-time-badge']) {
		background: var(--hx-color-chip-need);
		color: var(--hx-color-error-ink);
	}
</style>
