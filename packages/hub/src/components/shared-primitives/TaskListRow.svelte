<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script module lang="ts">
	export const example = {
		time: '07:30',
		title: 'Morning brief for Daniel',
		subtitle: 'Chief of Staff · primary Mac',
		frequency: 'Every day'
	};
</script>

<script lang="ts">
	import ScheduledTaskCard from './ScheduledTaskCard.svelte';

	let {
		time,
		title,
		subtitle,
		frequency,
		paused = false,
		pausedText,
		showFrequencyIcon
	}: {
		time: string;
		title: string;
		subtitle: string;
		frequency: string;
		paused?: boolean;
		pausedText?: string;
		showFrequencyIcon?: boolean;
	} = $props();
</script>

<hx-li data-harness-component="task-list-row" class="task-list-row">
	<ScheduledTaskCard
		{time}
		{title}
		{subtitle}
		{frequency}
		{paused}
		{pausedText}
		{showFrequencyIcon}
	/>
</hx-li>

<style>
	.task-list-row {
		box-sizing: border-box;
		display: block;
		min-width: 0;
		margin: 0;
		padding: 0;
		list-style: none;
	}
</style>
