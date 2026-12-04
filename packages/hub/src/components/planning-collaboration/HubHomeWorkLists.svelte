<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = {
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
					status: 'Blocked'
				},
				{
					title: 'Publish the Birch beta',
					meta: 'Birch · waiting on a name',
					status: 'Blocked'
				},
				{
					title: 'Renew the Cedar certificate',
					meta: 'Cedar · waiting on the store login',
					status: 'Blocked'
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
					status: 'Due now'
				},
				{
					title: 'Check the Birch payment balance',
					meta: 'Work · Birch · Daily',
					status: 'Due now'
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
					status: 'Overloaded'
				},
				{
					title: 'Studio Mac',
					meta: '3 sessions',
					status: 'Fine'
				},
				{
					title: 'Server',
					meta: '2 sessions',
					status: 'Fine'
				}
			]
		}
	};
</script>

<script lang="ts">
	import ItemList from '../shared-primitives/ItemList.svelte';

	type WorkListPanel = {
		label: string;
		count: string;
		actionLabel: string;
		rows: { title: string; meta: string; status: string }[];
	};

	let {
		needs,
		blocked,
		reminders,
		computers
	}: {
		/** Panel of open asks that wait on you, shown first on every width. */
		needs: WorkListPanel;
		/** Panel of open tasks that are blocked. */
		blocked: WorkListPanel;
		/** Panel of reminders that are due now. */
		reminders: WorkListPanel;
		/** Panel of computers and their session health. */
		computers: WorkListPanel;
	} = $props();
</script>

<hx-section data-harness-component="hub-home-work-lists" class="work-lists">
	<hx-div class="work-lists-panel">
		<ItemList {...needs} />
	</hx-div>
	<hx-div class="work-lists-panel work-lists-panel--secondary">
		<ItemList {...blocked} />
	</hx-div>
	<hx-div class="work-lists-panel work-lists-panel--secondary">
		<ItemList {...reminders} />
	</hx-div>
	<hx-div class="work-lists-panel work-lists-panel--secondary work-lists-panel--computers">
		<ItemList {...computers} />
	</hx-div>
</hx-section>

<style>
	/* Two-by-two grid on desktop; the phone artboard keeps only the Needs you panel. */
	.work-lists {
		display: grid;
		grid-template-columns: repeat(2, minmax(0, 1fr));
		gap: var(--hx-space-24) var(--hx-space-12);
		align-items: stretch;
		box-sizing: border-box;
		width: 100%;
		margin: 0;
		padding: 0;
	}

	.work-lists-panel {
		display: block;
		min-width: 0;
		height: 100%;
		margin: 0;
		padding: 0;
	}

	/* The design draws the Laptop "Overloaded" badge in the primary tone; the shared row maps it to error. */
	.work-lists-panel--computers :global(.item-list-row:first-child .status-badge) {
		background: var(--hx-color-primary-soft);
		color: var(--hx-color-primary-ink);
	}

	@media (max-width: 600px) {
		.work-lists {
			grid-template-columns: minmax(0, 1fr);
		}

		.work-lists-panel--secondary {
			display: none;
		}
	}
</style>
