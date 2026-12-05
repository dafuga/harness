<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_dpioafj5px -->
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
	import WorkItemList from '../shared-primitives/WorkItemList.svelte';

	let {
		rows
	}: {
		rows: { title: string; meta: string; due: string; tone: 'overdue' | 'soon' | 'later' }[];
	} = $props();
</script>

<hx-section data-harness-component="hub-work-dialog-task-list" class="task-list">
	<WorkItemList {rows} />
</hx-section>

<style>
	.task-list {
		display: block;
		box-sizing: border-box;
		width: 100%;
		max-width: 638px;
		margin: 0;
		padding: 0;
	}

	/* The design draws no hairline above the first row; the list's own border frames it. */
	@media (min-width: 601px) {
		.task-list :global(.work-item-list-item:first-child .work-item-row) {
			border-top: 0;
		}
	}

	/* Phone: each task is its own card, with wrapping titles and 12px due pills. */
	@media (max-width: 600px) {
		.task-list :global(.work-item-list) {
			width: 100%;
			border: 0;
			border-radius: 0;
			background: transparent;
			overflow: visible;
		}

		.task-list :global(.work-item-list-rows) {
			display: flex;
			flex-direction: column;
			gap: 8px;
		}

		.task-list :global(.work-item-row) {
			height: auto;
			min-height: 52px;
			padding: 10px 12px;
			border: 1px solid var(--hx-color-surface-card-line);
			border-radius: 10px;
		}

		.task-list :global(.work-item-row-text) {
			min-width: 0;
			max-width: none;
			height: auto;
			flex: 1 1 auto;
		}

		.task-list :global(.work-item-row-title) {
			font-size: 14px;
			font-weight: 600;
			line-height: 18.2px;
			white-space: normal;
		}

		.task-list :global(.work-item-row-meta) {
			font-size: 12px;
			font-weight: 400;
			line-height: 15.6px;
			white-space: normal;
		}

		.task-list :global([data-harness-component='due-time-badge']) {
			font-size: 12px;
			font-weight: 700;
		}
	}
</style>
