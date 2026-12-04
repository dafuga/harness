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
		/** Visible text of the text action at the end of the heading strip, such as Open Tasks. */
		actionLabel: string;
		/** Item rows in order, each with a title, its muted metadata and a status badge. */
		rows: { title: string; meta: string; status: string }[];
	} = $props();
</script>

<hx-div data-harness-component="item-list" class="item-list">
	<CardFrame flush>
		<GroupHeading {label} {count} {actionLabel} />
		<hx-ul class="item-list-rows">
			{#each rows as row, index (index)}
				<hx-li class="item-list-row" class:item-list-row--divided={index > 0}>
					<ItemRow title={row.title} meta={row.meta} status={row.status} />
				</hx-li>
			{/each}
		</hx-ul>
	</CardFrame>
</hx-div>

<style>
	.item-list {
		/* The design group box is 571px wide including its 1px border. */
		box-sizing: border-box;
		width: 571px;
		max-width: 100%;
		height: 100%;
		margin: 0;
		padding: 0;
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
		list-style: none;
	}

	/* A 1px hairline drawn inside the row so the stack keeps its 64px row height. */
	.item-list-row--divided {
		box-shadow: inset 0 1px 0 var(--hx-color-border);
	}
</style>
