<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_ag5h7u3uqw -->
<script lang="ts">
	import ListRow from '$reports/components/projects-sessions/hub-home/ListRow.svelte';
	import type { HomeRun } from '$reports/lib/projects-sessions/hub-home/hubHome.types';
	import type { SchedulesJobsView } from '../../lib/factories/SchedulesFactory.jobs';
	import '../shared-primitives/schedules-switch.css';
	let {
		view,
		interactive = false,
		jobDisabled,
		onChoose
	}: {
		view: SchedulesJobsView;
		/** Show Run now and the switch only when the page can act on a job. */
		interactive?: boolean;
		jobDisabled?: (job: HomeRun) => boolean;
		onChoose: (job: HomeRun, index: number) => void;
	} = $props();
</script>

<hx-section
	class="card"
	data-part="SchedulesJobs"
	data-harness-component="schedules-jobs"
	aria-label="Repeating jobs"
>
	{#if view.state === 'loading' || view.state === 'error'}
		<hx-p class="sub" role="status">{view.message}</hx-p>
	{:else if view.state === 'empty'}
		<hx-p class="sub">{view.message ?? 'No repeating jobs here.'}</hx-p>
	{:else}
		{#each view.rows as row (row.key)}
			<ListRow title={row.title} dotColor={row.paused ? undefined : 'ok'}>
				{#snippet meta()}
					<hx-span class="sub" data-field="quietLine">{row.line1}</hx-span>
					<hx-span class="sub">{row.line2}</hx-span>
				{/snippet}
				{#snippet actions()}
					{#if interactive}
						<hx-div class="row actions" data-field="buttons">
							<hx-button
								type="button"
								class="btn sm"
								disabled={row.paused || !row.canRun || jobDisabled?.(row.job)}
								onclick={() => onChoose(row.job, 0)}>Run now</hx-button
							>
							<hx-button
								type="button"
								class="jobsw"
								role="switch"
								aria-checked={!row.paused}
								aria-label={row.title + (row.paused ? ' resume' : ' pause')}
								disabled={!row.canToggle || jobDisabled?.(row.job)}
								onclick={() => onChoose(row.job, 1)}
								><hx-span class="track" aria-hidden="true"></hx-span></hx-button
							>
						</hx-div>
					{/if}
				{/snippet}
			</ListRow>
		{/each}
	{/if}
</hx-section>
