<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = {
		items: [
			{
				time: '07:30',
				title: 'Morning brief for Daniel',
				subtitle: 'Chief of Staff · primary Mac',
				frequency: 'Every day'
			},
			{
				time: '09:00',
				title: 'Nudge production call test',
				subtitle: 'Grok Bot · the box',
				frequency: 'One-off'
			}
		]
	};
</script>

<script lang="ts">
	import TaskListRow from './TaskListRow.svelte';

	let {
		items
	}: {
		items: {
			time: string;
			title: string;
			subtitle: string;
			frequency: string;
			paused?: boolean;
			pausedText?: string;
			showFrequencyIcon?: boolean;
		}[];
	} = $props();

	/** An explicit showFrequencyIcon wins; otherwise the human-readable One-off text omits the repeat icon. */
	const frequencyIconShown = (item: { frequency: string; showFrequencyIcon?: boolean }) =>
		item.showFrequencyIcon ?? item.frequency !== 'One-off';
</script>

<hx-ul data-harness-component="task-list" class="task-list">
	{#each items as item, index (index)}
		<TaskListRow
			time={item.time}
			title={item.title}
			subtitle={item.subtitle}
			frequency={item.frequency}
			paused={item.paused}
			pausedText={item.pausedText}
			showFrequencyIcon={frequencyIconShown(item)}
		/>
	{/each}
</hx-ul>

<style>
	.task-list {
		box-sizing: border-box;
		display: block;
		min-width: 0;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	/* Rows are 59px cards with an 8px gap between them, measured from the design crop (pitch 67px). */
	.task-list :global(.task-list-row + .task-list-row) {
		margin-top: 8px;
	}
</style>
