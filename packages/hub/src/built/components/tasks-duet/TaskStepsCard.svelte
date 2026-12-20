<script module lang="ts">
	export const example = {
		steps: [
			{ id: 's1', label: 'Checked test suite', status: 'done' as const },
			{
				id: 's2',
				label: 'Build preview bundle',
				status: 'current' as const,
				detail: 'Compiling routes'
			},
			{ id: 's3', label: 'Capture screenshots', status: 'pending' as const }
		]
	};
</script>

<script lang="ts">
	import type { DuetTaskStep } from './duetTasks.types';

	let { steps }: { steps: DuetTaskStep[] } = $props();

	import StepList from '$reports/components/projects-sessions/hub-home/StepList.svelte';
</script>

<StepList {steps} foldDone label="Task steps" />
