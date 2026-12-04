<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export type WorkRow = {
		/** Row title, such as an ask or task name. */
		title: string;
		/** Muted line under the title: owner, age or project detail. */
		meta: string;
		/** Status label shown on the right of the row. */
		status: string;
		/** Status badge colour variant; defaults to the error tone. */
		tone?: 'default' | 'error' | 'warning' | 'primary' | 'success' | 'info';
	};

	export type WorkPanel = {
		/** Panel name at the start of the heading, such as Needs you. */
		label: string;
		/** Count beside the panel name. */
		count: string;
		/** Visible text of the text action at the end of the heading. */
		actionLabel: string;
		/** Rows in order. */
		rows: WorkRow[];
	};

	/** Example data reproducing the approved Work lists crop. */
	export const example: {
		needs: WorkPanel;
		blocked: WorkPanel;
		reminders: WorkPanel;
		computers: WorkPanel;
	} = {
		needs: {
			label: 'Needs you',
			count: '3',
			actionLabel: 'Open Tasks',
			rows: [
				{
					title: 'Approve the Atlas release candidate',
					meta: 'Atlas · asked 40 min ago',
					status: 'Needs you'
				},
				{
					title: 'Pick a name for the Birch beta',
					meta: 'Birch · asked 12 min ago',
					status: 'Needs you'
				},
				{
					title: 'Sign in to the Cedar store account',
					meta: 'Cedar · asked 5 min ago',
					status: 'Needs you'
				}
			]
		},
		blocked: {
			label: 'Blocked',
			count: '4',
			actionLabel: 'Open Tasks',
			rows: [
				{
					title: 'Ship the Delta importer',
					meta: 'Delta · waiting on your answer above',
					status: 'Blocked',
					tone: 'warning'
				},
				{
					title: 'Publish the Birch beta',
					meta: 'Birch · waiting on a name',
					status: 'Blocked',
					tone: 'warning'
				},
				{
					title: 'Renew the Cedar certificate',
					meta: 'Cedar · waiting on the store login',
					status: 'Blocked',
					tone: 'warning'
				}
			]
		},
		reminders: {
			label: 'Reminders due',
			count: '2',
			actionLabel: 'Open Reminders',
			rows: [
				{
					title: 'Run the weekly approvals',
					meta: 'Work · Atlas · Weekly',
					status: 'Due now',
					tone: 'primary'
				},
				{
					title: 'Check the Birch payment balance',
					meta: 'Work · Birch · Daily',
					status: 'Due now',
					tone: 'primary'
				}
			]
		},
		computers: {
			label: 'Computers',
			count: '3',
			actionLabel: 'Open Computers',
			rows: [
				{
					title: 'Laptop',
					meta: '4 sessions · memory almost full',
					status: 'Overloaded',
					tone: 'primary'
				},
				{ title: 'Studio Mac', meta: '3 sessions', status: 'Fine', tone: 'success' },
				{ title: 'Server', meta: '2 sessions', status: 'Fine', tone: 'success' }
			]
		}
	};
</script>

<script lang="ts">
	import ItemList from '../shared-primitives/ItemList.svelte';

	let {
		needs,
		blocked,
		reminders,
		computers
	}: {
		/** Needs you panel: open asks. */
		needs: WorkPanel;
		/** Blocked panel: open blocked tasks. */
		blocked: WorkPanel;
		/** Reminders due panel: open reminders. */
		reminders: WorkPanel;
		/** Computers panel: open computers. */
		computers: WorkPanel;
	} = $props();
</script>

<hx-div class="work-lists" data-harness-component="hub-home-work-lists">
	<hx-div class="work-list work-list--needs">
		<ItemList
			label={needs.label}
			count={needs.count}
			actionLabel={needs.actionLabel}
			rows={needs.rows}
		/>
	</hx-div>
	<hx-div class="work-list work-list--secondary">
		<ItemList
			label={blocked.label}
			count={blocked.count}
			actionLabel={blocked.actionLabel}
			rows={blocked.rows}
		/>
	</hx-div>
	<hx-div class="work-list work-list--secondary">
		<ItemList
			label={reminders.label}
			count={reminders.count}
			actionLabel={reminders.actionLabel}
			rows={reminders.rows}
		/>
	</hx-div>
	<hx-div class="work-list work-list--secondary">
		<ItemList
			label={computers.label}
			count={computers.count}
			actionLabel={computers.actionLabel}
			rows={computers.rows}
		/>
	</hx-div>
</hx-div>

<style>
	.work-lists {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: 24px 12px;
	}

	.work-list {
		min-width: 0;
	}

	@media (max-width: 600px) {
		.work-lists {
			grid-template-columns: minmax(0, 1fr);
		}

		.work-list--secondary {
			display: none;
		}

		.work-list--needs :global(.item-row) {
			min-height: 0;
			padding: var(--hx-space-12) var(--hx-space-16);
		}

		.work-list--needs :global(.item-row-text) {
			gap: 0;
		}

		.work-list--needs :global(.item-row-title),
		.work-list--needs :global(.item-row-meta) {
			overflow: visible;
			text-overflow: clip;
			white-space: normal;
		}

		.work-list--needs :global(.item-row-title) {
			font-size: var(--hx-type-size-md);
			line-height: var(--hx-style-leading-compact);
		}

		.work-list--needs :global(.item-row-meta) {
			margin-top: var(--hx-space-4);
			font-size: var(--hx-type-size-xs);
			line-height: var(--hx-style-leading-compact);
		}

		.work-list--needs :global(.status-badge) {
			height: auto;
			padding: var(--hx-space-3) var(--hx-space-9);
			border-radius: var(--hx-radius-pill);
			font-size: var(--hx-type-size-xs);
			font-weight: var(--hx-style-weight-semibold);
			line-height: var(--hx-style-leading-snug);
		}
	}
</style>
