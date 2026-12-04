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
		rows
	}: {
		/** Group name shown at the start of the heading strip, such as Needs you. */
		label: string;
		/** Count shown beside the group name, such as 3. */
		count: string;
		/** Visible text of the action at the end of the heading strip, such as Open Tasks. */
		actionLabel: string;
		/** Item rows in display order; each row shows a title, its metadata and a status. */
		rows: { title: string; meta: string; status: string }[];
	} = $props();
</script>

<hx-div data-harness-component="item-list" class="item-list">
	<CardFrame flush>
		<GroupHeading {label} {count} {actionLabel} />
		<hx-ul class="item-list-rows">
			{#each rows as row, index (index)}
				<hx-li class="item-list-row">
					<ItemRow title={row.title} meta={row.meta} status={row.status} />
				</hx-li>
			{/each}
		</hx-ul>
	</CardFrame>
</hx-div>

<style>
	.item-list {
		/* The design group box is 571px wide and shrinks only on narrow screens. */
		box-sizing: border-box;
		width: 571px;
		max-width: 100%;
	}

	.item-list-rows {
		display: block;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.item-list-row {
		display: block;
		margin: 0;
		padding: 0;
	}

	/* Hairline separators: each row after the first pulls up over the previous row's last pixel,
	   so three 64px rows plus the 41px heading strip keep the design's 235px box height. */
	.item-list-row + .item-list-row {
		margin-top: -1px;
		border-top: 1px solid var(--hx-color-border);
	}
</style>
