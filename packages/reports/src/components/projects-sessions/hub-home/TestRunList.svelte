<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import Pill from '../../explorer-ui/explorer-kit/Pill.svelte';
	import EmptyMessage from './EmptyMessage.svelte';
	import TestStatusIcon from './TestStatusIcon.svelte';
	import type { TestRunListProps, TestRunRow } from './testRun.types';
	import { formatTestRunPill, formatTestRunTone } from './testRunFormat';
	import { clampPercent, shortSha } from './commitBuildFormat';
	import './TestRunList.css';

	let {
		runs,
		visual = false,
		currentSha = null,
		currentStatus = null,
		loading = false,
		error = null,
		emptyText = 'No test runs recorded yet.',
		onRetry,
		onRunTests,
		onOpenRun
	}: TestRunListProps = $props();

	const showRunNow = $derived(currentStatus === 'not-tested');
	const footText = $derived(
		visual
			? 'Run by TestFactory. Each run takes pictures on phone, tablet and desktop and compares them with the prototype.'
			: 'Run by TestFactory. Each run checks the contract and its failures.'
	);

	function isCurrent(run: TestRunRow): boolean {
		return Boolean(run.isCurrent || (currentSha != null && run.sha === currentSha));
	}
	function runTitle(run: TestRunRow): string {
		if (run.status === 'none') return 'No test run on this commit';
		if (run.runId != null)
			return `Run #${run.runId}${run.status === 'testing' ? ' · running' : ''}`;
		return formatTestRunPill(run.status);
	}
	function rowWord(status: TestRunRow['status']): 'ok' | 'fail' | 'stale' | 'run' {
		if (status === 'tested') return 'ok';
		if (status === 'failing') return 'fail';
		if (status === 'testing') return 'run';
		return 'stale';
	}
</script>

<hx-section
	class="trl-box"
	data-part="TestRunList"
	data-harness-component="test-run-list"
	aria-label="Test runs"
>
	<hx-div class="trl-head">
		<hx-h3 class="trl-title">Test runs</hx-h3>
		<hx-span class="trl-spacer"></hx-span>
		{#if showRunNow && onRunTests && !loading && !error}
			<hx-button type="button" class="trl-btn" onclick={() => onRunTests?.()}
				>Run tests now</hx-button
			>
		{/if}
	</hx-div>

	{#if loading}
		<EmptyMessage kind="loading" text="Loading test runs…" />
	{:else if error}
		<EmptyMessage kind="error" text={error} retry={onRetry ? () => onRetry?.() : undefined} />
	{:else if runs.length === 0}
		<EmptyMessage kind="empty" text={emptyText} />
	{:else}
		<hx-div class="trl-list" role="list">
			{#each runs as run (run.sha)}
				{@const current = isCurrent(run)}
				<hx-div class="trl-item" role="listitem">
					<hx-button
						type="button"
						class="trl-row"
						class:trl-row-current={current}
						data-sha={run.sha}
						onclick={() => onOpenRun?.(run.sha)}
					>
						<hx-code class="trl-sha">{shortSha(run.sha)}</hx-code>
						<hx-span class="trl-body">
							<hx-strong class="trl-run">{runTitle(run)}</hx-strong>
							<hx-span class="trl-sub">{run.message} · {run.time}</hx-span>
							<hx-span class="trl-pills">
								<hx-span class="trl-pill-wrap" data-tone={formatTestRunTone(run.status)}>
									<Pill variant="compact" tone={formatTestRunTone(run.status)} state={run.status}>
										<TestStatusIcon
											word={rowWord(run.status)}
											spinning={run.status === 'testing'}
										/>{formatTestRunPill(run.status)}
									</Pill>
								</hx-span>
								{#if visual && run.matchPercent != null && run.status !== 'testing' && run.status !== 'none'}
									<hx-span class="trl-pill-wrap" data-tone="neutral">
										<Pill variant="compact" tone="neutral"
											>{clampPercent(run.matchPercent)}% like the prototype</Pill
										>
									</hx-span>
								{/if}
								{#if !visual && run.status !== 'none' && run.status !== 'testing' && run.passed != null && run.total != null}
									<hx-span class="trl-pill-wrap" data-tone="neutral">
										<Pill variant="compact" tone="neutral"
											>{run.passed} of {run.total} unit tests</Pill
										>
									</hx-span>
								{/if}
								{#if current}
									<hx-span class="trl-pill-wrap" data-tone="ok">
										<Pill variant="compact" tone="ok">You are here</Pill>
									</hx-span>
								{/if}
							</hx-span>
						</hx-span>
						<hx-svg
							class="trl-chevron"
							viewBox="0 0 24 24"
							width="16"
							height="16"
							fill="none"
							stroke="currentColor"
							stroke-width="2"
							aria-hidden="true"><hx-svg-path d="M9 6l6 6-6 6" /></hx-svg
						>
					</hx-button>
				</hx-div>
			{/each}
		</hx-div>
	{/if}

	<hx-p class="trl-foot">{footText}</hx-p>
</hx-section>
