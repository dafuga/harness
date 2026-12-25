<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import Pill from '../../explorer-ui/explorer-kit/Pill.svelte';
	import EmptyMessage from './EmptyMessage.svelte';
	import TestStatusCard from './TestStatusCard.svelte';
	import TestStatusIcon from './TestStatusIcon.svelte';
	import type { TestStatusBadgeProps } from './testRun.types';
	import {
		formatTestLine,
		formatTestPillText,
		formatTestStatus,
		formatTestWhat
	} from './testRunFormat';
	import { shortSha } from './commitBuildFormat';
	import './TestStatusBadge.css';

	let {
		data = null,
		variant = 'card',
		loading = false,
		error = null,
		onRetry,
		onRunTests,
		onOpenRuns,
		onSeeChanges,
		onOpenBreakdown
	}: TestStatusBadgeProps = $props();

	const statusInfo = $derived(data ? formatTestStatus(data.status) : null);
	const line = $derived(data ? formatTestLine(data) : '');
	const what = $derived(data ? formatTestWhat(data) : '');
	const pillText = $derived(data ? formatTestPillText(data) : '');
	const titleText = $derived(statusInfo ? `${statusInfo.label} · ${line}` : '');
	const spinning = $derived(data?.status === 'testing');
	const badgeLink = $derived.by(() => {
		if (!data) return null;
		if (data.status === 'failing' && data.previousPassingSha && onSeeChanges) {
			const from = data.previousPassingSha;
			return { text: 'See what changed', run: () => onSeeChanges(from, data.currentSha) };
		}
		if (data.status === 'not-tested' && data.lastTestedSha && onSeeChanges) {
			const from = data.lastTestedSha;
			return { text: `Changes since ${from}`, run: () => onSeeChanges(from, data.currentSha) };
		}
		if (data.runId != null && onOpenRuns)
			return { text: `Run #${data.runId}`, run: () => onOpenRuns() };
		return null;
	});
</script>

{#if variant === 'card'}
	<TestStatusCard
		{data}
		{loading}
		{error}
		{onRetry}
		{onRunTests}
		{onOpenRuns}
		{onSeeChanges}
		{onOpenBreakdown}
	/>
{:else if variant === 'pill'}
	{#if data && statusInfo}
		<hx-span
			class="tst-pill-wrap"
			data-part="TestStatusBadge"
			data-harness-component="test-status-badge"
			data-variant="pill"
			data-tone={statusInfo.tone}
			title={titleText}
		>
			<Pill variant="compact" tone={statusInfo.tone} state={data.status}
				><TestStatusIcon word={statusInfo.word} {spinning} />{pillText}</Pill
			>
		</hx-span>
	{/if}
{:else if variant === 'mini'}
	{#if data && statusInfo}
		<hx-i
			class="tst-mini"
			data-part="TestStatusBadge"
			data-harness-component="test-status-badge"
			data-variant="mini"
			data-tone={statusInfo.tone}
			title={statusInfo.label}
			aria-label={statusInfo.label}><TestStatusIcon word={statusInfo.word} {spinning} /></hx-i
		>
	{/if}
{:else if !data || loading || error}
	<hx-div
		class="tst-badge"
		data-part="TestStatusBadge"
		data-harness-component="test-status-badge"
		data-variant="badge"
	>
		{#if loading}<EmptyMessage kind="loading" text="Loading tests…" />
		{:else if error}<EmptyMessage
				kind="error"
				text={error}
				retry={onRetry ? () => onRetry?.() : undefined}
			/>
		{:else}<EmptyMessage kind="empty" text="No test runs recorded yet." />{/if}
	</hx-div>
{:else}
	<hx-div
		class="tst-badge"
		data-part="TestStatusBadge"
		data-harness-component="test-status-badge"
		data-variant="badge"
		data-tone={statusInfo?.tone}
	>
		<hx-div class="tst-badge-row">
			<hx-span class="tst-pill-wrap" data-tone={statusInfo?.tone}>
				<Pill variant="compact" tone={statusInfo?.tone ?? 'neutral'} state={data.status}
					><TestStatusIcon word={statusInfo?.word ?? 'ok'} {spinning} />{statusInfo?.label}</Pill
				>
			</hx-span>
			<hx-span class="tst-muted">{line}</hx-span>
		</hx-div>
		<hx-div class="tst-badge-row">
			<hx-span class="tst-muted"
				>{what} · on <hx-code class="tst-sha">{shortSha(data.currentSha)}</hx-code></hx-span
			>
			<hx-span class="tst-spacer"></hx-span>
			{#if badgeLink}<hx-button type="button" class="tst-link-btn" onclick={() => badgeLink?.run()}
					>{badgeLink.text}</hx-button
				>{/if}
		</hx-div>
	</hx-div>
{/if}
