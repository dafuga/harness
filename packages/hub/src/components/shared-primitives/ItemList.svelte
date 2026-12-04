<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = {
		label: 'Needs you',
		count: '3',
		actionLabel: 'Open Tasks',
		rows: [
			{
				title: 'Approve the Atlas release candidate',
				meta: 'Atlas · asked 40 min ago',
				status: 'Needs you',
				tone: 'error'
			},
			{
				title: 'Pick a name for the Birch beta',
				meta: 'Birch · asked 12 min ago',
				status: 'Needs you',
				tone: 'error'
			},
			{
				title: 'Sign in to the Cedar store account',
				meta: 'Cedar · asked 5 min ago',
				status: 'Needs you',
				tone: 'error'
			}
		]
	};
</script>

<script lang="ts">
	import CardFrame from './CardFrame.svelte';
	import GroupHeading from './GroupHeading.svelte';
	import ItemRow from './ItemRow.svelte';

	let {
		label,
		count,
		actionLabel,
		rows,
		tone = 'default'
	}: {
		/** Group name shown at the start of the heading strip, such as Needs you or Blocked. */
		label: string;
		/** Count shown beside the group name, such as 3 or 4. */
		count: string;
		/** Visible text of the text action at the end of the heading strip, such as Open Tasks. */
		actionLabel: string;
		/** Item rows in order, each with its title, muted meta line and status badge. */
		rows: {
			title: string;
			meta: string;
			status: string;
			/** Status badge colour variant; the row defaults to the crop's error tone. */
			tone?: 'default' | 'error' | 'warning' | 'primary' | 'success' | 'info';
		}[];
		/** Border colour variant of the group box; defaults to the crop's neutral border. */
		tone?: 'default' | 'error' | 'warning';
	} = $props();
</script>

<hx-div data-harness-component="item-list" class="item-list">
	<CardFrame {tone} flush>
		<GroupHeading {label} {count} {actionLabel} />
		<hx-ul class="item-list-rows">
			{#each rows as row, index}
				<hx-li class="item-list-row" data-index={index}>
					<ItemRow title={row.title} meta={row.meta} status={row.status} tone={row.tone} />
				</hx-li>
			{/each}
		</hx-ul>
	</CardFrame>
</hx-div>

<style>
	.item-list {
		/* The design group box is 571px wide and sizes to its heading strip and rows. */
		box-sizing: border-box;
		width: min(100%, 571px);
		height: 100%;
		margin: 0;
	}

	.item-list-rows {
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.item-list-row {
		/* Rows keep their 64px height; the hairline sits over the empty top edge of each row. */
		position: relative;
		margin: 0;
		padding: 0;
	}

	.item-list-row:not(:first-child)::before {
		content: '';
		position: absolute;
		top: 0;
		right: 0;
		left: 0;
		height: 1px;
		background: var(--hx-color-border);
	}
</style>
