<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import Pill from '../../explorer-ui/explorer-kit/Pill.svelte';
	import type { CommitMeasureDelta, CommitTestResult } from './commitBuild.types';
	import { formatMeasureDelta } from './commitBuildFormat';

	let {
		tests,
		testRunnerLabel = null,
		measures,
		measuresNote = null,
		isRange = false
	}: {
		tests?: readonly CommitTestResult[];
		testRunnerLabel?: string | null;
		measures?: readonly CommitMeasureDelta[];
		measuresNote?: string | null;
		isRange?: boolean;
	} = $props();

	const passedTests = $derived((tests ?? []).filter((item) => item.passed).length);
	const totalTests = $derived((tests ?? []).length);
</script>

{#if tests !== undefined}
	<hx-section class="cd-box">
		<hx-div class="cd-box-head">
			<hx-h3 class="cd-section-title">Tests</hx-h3>
			<hx-span class="cd-spacer"></hx-span>
			{#if totalTests > 0}
				<hx-span class="cd-pill-wrap" data-tone={passedTests === totalTests ? 'ok' : 'warn'}>
					<Pill variant="compact" tone={passedTests === totalTests ? 'ok' : 'warn'}
						>{passedTests} of {totalTests} passed</Pill
					>
				</hx-span>
			{/if}
		</hx-div>
		{#if totalTests === 0}
			<hx-p class="cd-muted">No test results recorded for this commit.</hx-p>
		{:else}
			<hx-div class="cd-tests">
				{#each tests as item (item.name)}
					<hx-div class="cd-test-row" data-passed={item.passed ? 'true' : 'false'}>
						<hx-span class="cd-test-icon" aria-hidden="true">{item.passed ? '✓' : '✕'}</hx-span>
						<hx-span>{item.name}{item.detail ? `. ${item.detail}` : ''}</hx-span>
					</hx-div>
				{/each}
			</hx-div>
			{#if testRunnerLabel}<hx-p class="cd-note">{testRunnerLabel}</hx-p>{/if}
		{/if}
	</hx-section>
{/if}

{#if measures !== undefined}
	<hx-section class="cd-box">
		<hx-div class="cd-box-head">
			<hx-h3 class="cd-section-title">Size and speed</hx-h3>
			<hx-span class="cd-spacer"></hx-span>
			<hx-span class="cd-muted">{isRange ? 'Over these commits' : 'In this commit'}</hx-span>
		</hx-div>
		{#if measures.length === 0}
			<hx-p class="cd-muted">Not measured for this commit.</hx-p>
		{:else}
			<hx-div class="cd-deltas">
				{#each measures as row (row.label)}
					{@const delta = formatMeasureDelta(row)}
					<hx-span class="cd-delta-label">{row.label}</hx-span>
					<hx-strong class="cd-delta-val">{row.value}</hx-strong>
					<hx-span class="cd-delta-diff" data-tone={delta.tone}>{delta.text}</hx-span>
				{/each}
			</hx-div>
		{/if}
		{#if measuresNote}<hx-p class="cd-note">{measuresNote}</hx-p>{/if}
	</hx-section>
{/if}
