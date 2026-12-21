<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import Pill from '../../explorer-ui/explorer-kit/Pill.svelte';
	import DetailList from '../../shared-primitives/DetailList.svelte';
	import BuildProgress from './BuildProgress.svelte';
	import type { BuildBadgeProps } from './commitBuild.types';
	import {
		clampPercent,
		formatBuildPillText,
		formatBuildStatus,
		matchPercentTone,
		safeExternalUrl,
		shortSha
	} from './commitBuildFormat';
	import './BuildBadge.css';

	let { data, variant = 'card', onOpenCompare, onOpenPart, onOpenPr }: BuildBadgeProps = $props();

	const statusInfo = $derived(formatBuildStatus(data.status));
	const pillText = $derived(formatBuildPillText(data.status, data.builtPercent, data.matchPercent));
	const matchPct = $derived(data.matchPercent != null ? clampPercent(data.matchPercent) : null);
	const matchTone = $derived(matchPct != null ? matchPercentTone(matchPct) : 'neutral');
	const showProgress = $derived(data.builtPercent != null);
	const detailRows = $derived.by(() => {
		const rows: Array<{ key: string; label: string }> = [{ key: 'where', label: 'Where' }];
		if (data.visual !== false) rows.push({ key: 'match', label: 'Like the prototype' });
		if (data.missingParts !== undefined) rows.push({ key: 'left', label: 'Still to build' });
		return rows;
	});
	const branchPrUrl = $derived(
		data.location?.kind === 'branch' ? safeExternalUrl(data.location.prUrl) : null
	);
</script>

{#if variant === 'pill'}
	<hx-span
		class="bbg-pill-wrap"
		data-part="BuildBadge"
		data-harness-component="build-badge"
		data-variant="pill"
		data-tone={statusInfo.tone}
		title={statusInfo.label}
	>
		<Pill variant="compact" tone={statusInfo.tone} state={data.status}>{pillText}</Pill>
	</hx-span>
{:else}
	<hx-section
		class="bbg-card"
		data-part="BuildBadge"
		data-harness-component="build-badge"
		data-variant="card"
		data-tone={statusInfo.tone}
		aria-label="In the real app"
	>
		<hx-div class="bbg-head">
			<hx-h3 class="bbg-title">In the real app</hx-h3>
			<hx-span class="bbg-spacer"></hx-span>
			<hx-span class="bbg-pill-wrap" data-tone={statusInfo.tone}>
				<Pill variant="compact" tone={statusInfo.tone} state={data.status}>{statusInfo.label}</Pill>
			</hx-span>
		</hx-div>

		{#if showProgress}
			<BuildProgress
				variant="inline"
				data={{
					title: 'Parts built',
					percent: data.builtPercent ?? 0,
					builtCount: data.builtCount ?? 0,
					totalCount: data.totalCount ?? 0,
					label: 'Parts built'
				}}
			/>
		{/if}

		<DetailList rows={detailRows} rowKey={(row) => row.key} className="bbg-details">
			{#snippet label(row)}
				<hx-span class="bbg-dt">{row.label}</hx-span>
			{/snippet}
			{#snippet children(row)}
				{#if row.key === 'where'}
					<hx-span class="bbg-dd">
						{#if data.location?.kind === 'branch'}
							On {data.location.branch}
							{#if data.location.prNumber}
								{' · '}
								{#if branchPrUrl}
									<hx-a
										class="bbg-link"
										href={branchPrUrl}
										target="_blank"
										rel="noopener noreferrer"
										onclick={() =>
											onOpenPr?.(
												data.location?.kind === 'branch' ? (data.location.prNumber ?? 0) : 0
											)}>PR #{data.location.prNumber}</hx-a
									>
								{:else if onOpenPr}
									<hx-button
										type="button"
										class="bbg-link-btn"
										onclick={() =>
											onOpenPr?.(
												data.location?.kind === 'branch' ? (data.location.prNumber ?? 0) : 0
											)}>PR #{data.location.prNumber}</hx-button
									>
								{:else}
									PR #{data.location.prNumber}
								{/if}
							{/if}
							{#if data.location.sha}
								{' · '}
								<hx-code class="bbg-sha">{shortSha(data.location.sha)}</hx-code>
							{/if}
						{:else if data.location?.kind === 'build'}
							Build {data.location.version}
							{#if data.location.sha}
								{' · '}
								<hx-code class="bbg-sha">{shortSha(data.location.sha)}</hx-code>
							{/if}
							{#if data.location.builtAt}{' · '}{data.location.builtAt}{/if}
						{:else if data.location?.kind === 'unrecorded'}
							<hx-span class="bbg-muted">Built, the build is not recorded</hx-span>
						{:else}
							<hx-span class="bbg-muted">Not in any build yet</hx-span>
						{/if}
						{#if data.connected === false}
							<hx-span class="bbg-note">Built, not connected</hx-span>
						{/if}
					</hx-span>
				{:else if row.key === 'match'}
					<hx-span class="bbg-dd">
						{#if data.status === 'not-compared'}
							<hx-span class="bbg-muted">Not compared</hx-span>
							{#if onOpenCompare}
								{' · '}
								<hx-button
									type="button"
									class="bbg-link-btn"
									onclick={() => onOpenCompare?.(data.partId)}>Compare</hx-button
								>
							{/if}
						{:else if matchPct == null}
							<hx-span class="bbg-muted">Nothing to compare yet</hx-span>
						{:else}
							<hx-strong class="bbg-match" data-tone={matchTone}>{matchPct}% match</hx-strong>
							{#if data.comparedLabel}
								<hx-span class="bbg-muted"> · {data.comparedLabel}</hx-span>
							{/if}
							{#if data.canCompare && onOpenCompare}
								{' · '}
								<hx-button
									type="button"
									class="bbg-link-btn"
									onclick={() => onOpenCompare?.(data.partId)}>Compare side by side</hx-button
								>
							{/if}
						{/if}
					</hx-span>
				{:else if data.missingParts?.length}
					<hx-div class="bbg-chips">
						{#each data.missingParts as part (part.id)}
							<hx-button
								type="button"
								class="bbg-chip"
								title={part.id}
								onclick={() => onOpenPart?.(part.id)}
							>
								<hx-span>{part.label}</hx-span>
								<hx-span class="bbg-chip-state" data-status={part.status}>
									{part.kindLabel ? `${part.kindLabel}, ` : ''}{part.status === 'building'
										? 'building'
										: 'not built'}
								</hx-span>
							</hx-button>
						{/each}
					</hx-div>
				{:else}
					<hx-span class="bbg-ok">Nothing. Every part is built and connected.</hx-span>
				{/if}
			{/snippet}
		</DetailList>
	</hx-section>
{/if}
