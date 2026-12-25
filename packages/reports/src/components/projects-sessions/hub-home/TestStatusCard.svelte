<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import Pill from '../../explorer-ui/explorer-kit/Pill.svelte';
	import DetailList from '../../shared-primitives/DetailList.svelte';
	import EmptyMessage from './EmptyMessage.svelte';
	import TestStatusIcon from './TestStatusIcon.svelte';
	import type { TestStatusBadgeProps } from './testRun.types';
	import { formatMatchTone, formatTestStatus } from './testRunFormat';
	import { pluralLabel, shortSha } from './commitBuildFormat';
	import './TestStatusBadge.css';

	let {
		data = null,
		loading = false,
		error = null,
		onRetry,
		onRunTests,
		onOpenRuns,
		onSeeChanges,
		onOpenBreakdown
	}: TestStatusBadgeProps = $props();

	const statusInfo = $derived(data ? formatTestStatus(data.status) : null);
	const spinning = $derived(data?.status === 'testing');
	const matchTone = $derived(data ? formatMatchTone(data.matchPercent) : 'warn');
	const runSuffix = $derived.by(() => {
		if (!data?.runAt) return '';
		return data.status === 'testing'
			? ` · ${data.runAt}`
			: ` · ${data.runAt}${data.runDuration ? ` · took ${data.runDuration}` : ''}`;
	});
	const detailRows = $derived.by(() => {
		const rows = [
			{ key: 'version', label: 'This version' },
			{ key: 'run', label: data?.status === 'not-tested' ? 'Last tested' : 'Run' }
		];
		if (data?.visual) {
			rows.push({ key: 'screenshot', label: 'Screenshot test' });
			if (data.designMatchLabel) rows.push({ key: 'designmatch', label: 'Design match' });
		}
		rows.push({ key: 'tests', label: data?.visual ? 'Other tests' : 'Unit tests' });
		if (onOpenBreakdown) rows.unshift({ key: 'every', label: 'Every test' });
		return rows;
	});
</script>

<hx-section
	class="tst-card"
	data-part="TestStatusBadge"
	data-harness-component="test-status-badge"
	data-variant="card"
	data-tone={statusInfo?.tone}
	aria-label="Tests"
>
	<hx-div class="tst-head">
		<hx-h3 class="tst-title">Tests</hx-h3>
		<hx-span class="tst-spacer"></hx-span>
		{#if data && statusInfo}
			<hx-span class="tst-pill-wrap" data-tone={statusInfo.tone}>
				<Pill variant="compact" tone={statusInfo.tone} state={data.status}
					><TestStatusIcon word={statusInfo.word} {spinning} />{statusInfo.label}</Pill
				>
			</hx-span>
		{/if}
	</hx-div>
	{#if loading}
		<EmptyMessage kind="loading" text="Loading tests…" />
	{:else if error}
		<EmptyMessage kind="error" text={error} retry={onRetry ? () => onRetry?.() : undefined} />
	{:else if !data}
		<EmptyMessage kind="empty" text="No test runs recorded yet." />
	{:else}
		<DetailList rows={detailRows} rowKey={(row) => row.key} className="tst-details">
			{#snippet label(row)}<hx-span class="tst-dt">{row.label}</hx-span>{/snippet}
			{#snippet children(row)}
				{#if row.key === 'every'}
					<hx-span class="tst-dd"
						><hx-button type="button" class="tst-link-btn" onclick={() => onOpenBreakdown?.()}
							>{data.visual
								? 'Screenshot cases and checks'
								: 'Each unit test, with what it checks'}</hx-button
						></hx-span
					>
				{:else if row.key === 'version'}
					<hx-span class="tst-dd"
						><hx-code class="tst-sha">{shortSha(data.currentSha)}</hx-code
						>{#if data.currentMessage}{' '}<hx-span class="tst-muted"
								>· {data.currentMessage}</hx-span
							>{/if}</hx-span
					>
				{:else if row.key === 'run'}
					<hx-span class="tst-dd">
						{#if data.status === 'not-tested'}
							{#if data.lastTestedSha}<hx-code class="tst-sha">{data.lastTestedSha}</hx-code>{/if}
							{#if data.behindCount != null && data.behindCount > 0}<hx-span class="tst-warn-t">
									· {pluralLabel(data.behindCount, 'commit')} behind</hx-span
								>{/if}
							{#if onRunTests}<hx-span> · </hx-span><hx-button
									type="button"
									class="tst-link-btn"
									onclick={() => onRunTests?.()}>Run tests now</hx-button
								>{/if}
						{:else if data.runId != null && onOpenRuns}
							<hx-button type="button" class="tst-link-btn" onclick={() => onOpenRuns?.()}
								>#{data.runId}</hx-button
							><hx-span class="tst-muted">{runSuffix}</hx-span>
						{:else if data.runId != null}
							<hx-span>#{data.runId}</hx-span><hx-span class="tst-muted">{runSuffix}</hx-span>
						{:else}<hx-span class="tst-muted">{runSuffix.slice(3)}</hx-span>{/if}
					</hx-span>
				{:else if row.key === 'screenshot'}
					<hx-span class="tst-dd">
						{#if data.status === 'testing'}<hx-span class="tst-muted"
								>Taking pictures on phone, tablet and desktop</hx-span
							>
						{:else if data.matchPercent == null}<hx-span class="tst-muted"
								>No screenshot test recorded yet</hx-span
							>
						{:else}<hx-strong
								class={matchTone === 'ok'
									? 'tst-ok-t'
									: matchTone === 'error'
										? 'tst-err-t'
										: 'tst-warn-t'}>{data.matchPercent}% like the prototype</hx-strong
							>
							<hx-span class="tst-muted"
								>{data.status === 'not-tested' && data.lastTestedSha
									? `on ${data.lastTestedSha}`
									: 'on phone, tablet and desktop'}</hx-span
							>{/if}
					</hx-span>
				{:else if row.key === 'designmatch'}
					<hx-span class="tst-dd">{data.designMatchLabel}</hx-span>
				{:else}
					<hx-span class="tst-dd">
						{#if data.status === 'testing'}<hx-span class="tst-muted">Running</hx-span>
						{:else if data.status === 'not-tested'}<hx-span class="tst-muted"
								>Passed on {data.lastTestedSha ?? 'an earlier version'}</hx-span
							>
						{:else if data.passed != null && data.total != null}<hx-span
								class={data.passed === data.total ? 'tst-ok-t' : 'tst-err-t'}
								>{data.passed} of {data.total} passed</hx-span
							>{/if}
					</hx-span>
				{/if}
			{/snippet}
		</DetailList>
		{#if data.status === 'failing' && data.failingNames?.length}
			<hx-div class="tst-fail-list">
				{#each data.failingNames as name (name)}<hx-div class="tst-fail-row"
						><TestStatusIcon word="fail" /><hx-span>{name}</hx-span></hx-div
					>{/each}
			</hx-div>
			{#if data.previousPassingSha && onSeeChanges}
				<hx-div
					><hx-button
						type="button"
						class="tst-link-btn"
						onclick={() => onSeeChanges?.(data.previousPassingSha as string, data.currentSha)}
						>See what changed since it last passed</hx-button
					></hx-div
				>
			{/if}
		{/if}
	{/if}
</hx-section>
