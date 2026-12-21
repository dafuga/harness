<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<!-- @harness-uid u_3aoxrxjper -->
<script lang="ts">
	import DetailList from '../../shared-primitives/DetailList.svelte';
	import HarnessIcon from '../../explorer-ui/HarnessIcon.svelte';
	import BuildBadge from './BuildBadge.svelte';
	import CommitBadge from './CommitBadge.svelte';
	import TestStatusBadge from './TestStatusBadge.svelte';
	import { testStatusFromSummary } from '$reports/lib/projects-sessions/hub-home/testStatusView';
	import { iconFor } from '$reports/lib/projects-sessions/hub-home/platformsView';
	import type { PartInspectorSheetProps } from './PartInspectorSheet.types';
	import './PartInspectorSheet.css';

	let {
		part,
		platformName,
		platformNote,
		platformBuiltPercent,
		commitBadge,
		buildBadge,
		testStatusBadge,
		onClose,
		onOpenHistory,
		onGoToPage
	}: PartInspectorSheetProps = $props();

	const note = $derived(platformNote ?? part.platformNote ?? null);
	const builtPct = $derived(platformBuiltPercent ?? part.platformBuiltPercent ?? null);
	const testData = $derived.by(() => {
		if (!part.tests) return null;
		const candidate = part.commit?.sha ?? part.tests.sha ?? '';
		if (!/^[a-f0-9]{7,40}$/i.test(candidate.trim())) return null;
		try {
			// The inspector summary carries test counts only, so it reads as unit tests.
			return testStatusFromSummary(part.tests, { visual: false, currentSha: candidate });
		} catch {
			return null;
		}
	});
	const openCount = $derived(part.openCommentCount ?? part.commentPreviews?.length ?? 0);
	const buildData = $derived(part.build ?? { partId: part.id, status: 'not-built' as const });
	const designMatch = $derived(
		part.build?.designMatch?.rounds?.length ? part.build.designMatch : null
	);
	const formatSec = (ms: number) => `${(Math.max(0, ms) / 1000).toFixed(1)}s`;
	const detailRows = $derived([
		'Built',
		...(designMatch ? ['Design match'] : []),
		'Platforms',
		...(part.factories?.length ? ['Factories'] : []),
		...(platformName ? [`On ${platformName}`] : []),
		'Tests',
		'Comments'
	]);

	function handleKeydown(event: KeyboardEvent) {
		if (event.key === 'Escape' && onClose) {
			event.stopPropagation();
			onClose();
		}
	}
</script>

<svelte:window onkeydown={handleKeydown} />

<hx-div
	class="pis-backdrop"
	role="presentation"
	onclick={(event) => {
		if (event.target === event.currentTarget) onClose?.();
	}}
>
	<hx-div
		class="pis"
		role="dialog"
		aria-modal="true"
		aria-label={`Part: ${part.name}`}
		data-part="PartInspectorSheet"
		data-harness-component="part-inspector-sheet"
	>
		<hx-div class="pis-head">
			<hx-strong>{part.name}</hx-strong>
			<hx-button type="button" class="pis-close" aria-label="Close" onclick={() => onClose?.()}>
				<HarnessIcon name="close" size={18} />
			</hx-button>
		</hx-div>

		<hx-div class="pis-body">
			<hx-div class="pis-row">
				<hx-span class="pis-pill" class:info={part.side === 'Server'}>{part.kind}</hx-span>
				<hx-code class="pis-code">{part.id}</hx-code>
				<hx-span class="pis-spacer"></hx-span>
				<hx-span class="pis-mut">{part.projectName}</hx-span>
			</hx-div>
			{#if part.summary}<hx-p class="pis-mut">{part.summary}</hx-p>{/if}

			{#if commitBadge}
				{@render commitBadge()}
			{:else if part.commit}
				<CommitBadge
					variant="full"
					commit={part.commit}
					stateInfo={part.commitState ?? { state: 'main' }}
					onOpenHistory={onOpenHistory ? () => onOpenHistory?.(part) : undefined}
				/>
			{:else}
				<hx-div class="pis-cbx"><hx-span class="pis-mut">Commit not recorded</hx-span></hx-div>
			{/if}

			<hx-div class="pis-dl-wrap">
				<DetailList rows={detailRows} rowKey={(row) => row} grouped={false}>
					{#snippet label(row)}{row}{/snippet}
					{#snippet children(row)}
						{#if row === 'Built'}
							{#if buildBadge}{@render buildBadge()}
							{:else}
								<BuildBadge variant="pill" data={buildData} />
								{#if part.build?.builtPercent != null}<hx-span class="pis-mut">
										{part.build.builtPercent}% of its parts</hx-span
									>{/if}
								{#if part.build?.matchPercent != null}<hx-span class="pis-mut">
										· {part.build.matchPercent}% match</hx-span
									>{/if}
							{/if}
						{:else if row === 'Design match' && designMatch}
							<hx-div class="pis-pfb">
								{#each designMatch.rounds as r (r.round)}
									<hx-span class="pis-chip"
										>R{r.round} {r.matchPercent.toFixed(1)}% ({formatSec(r.elapsedMs)})</hx-span
									>
								{/each}
							</hx-div>
							<hx-span class="pis-mut">
								Target {designMatch.targetPercent}% · {formatSec(
									designMatch.totalElapsedMs
								)}{designMatch.model ? ` · ${designMatch.model}` : ''}
							</hx-span>
						{:else if row === 'Platforms'}
							{#if part.platforms?.length}
								<hx-div class="pis-pfb">
									{#each part.platforms as plat (plat.id)}
										<hx-span class="pis-chip">
											<hx-svg
												width="14"
												height="14"
												viewBox="0 0 24 24"
												stroke="currentColor"
												fill="none"
												stroke-width="1.7"
												stroke-linejoin="round"
												stroke-linecap="round"
												aria-hidden="true"
											>
												<hx-svg-path d={iconFor(plat.id)} />
											</hx-svg>
											{plat.name}
										</hx-span>
									{/each}
								</hx-div>
							{:else}<hx-span class="pis-mut">Not recorded</hx-span>{/if}
						{:else if row === 'Factories'}{part.factories?.join(', ')}
						{:else if platformName && row === `On ${platformName}`}
							{#if note}<hx-span class="pis-warn-t">{note}</hx-span>
							{:else}<hx-span class="pis-ok-t">Runs here</hx-span>{#if builtPct != null}<hx-span
										class="pis-mut"
									>
										· {builtPct}% of the page built for {platformName}</hx-span
									>{/if}{/if}
						{:else if row === 'Tests'}
							{#if testStatusBadge}{@render testStatusBadge()}
							{:else if testData}<TestStatusBadge variant="badge" data={testData} />
							{:else if part.tests}<hx-span
									>{part.tests.passed} of {part.tests.total} passed</hx-span
								>{#if part.tests.sha}<hx-span class="pis-mut"> on {part.tests.sha}</hx-span>{/if}
							{:else}<hx-span class="pis-mut">Not recorded</hx-span>{/if}
						{:else if openCount > 0}
							<hx-span>{openCount} {openCount === 1 ? 'open comment' : 'open comments'}</hx-span>
							{#if part.commentPreviews?.length}<hx-ul class="pis-comments"
									>{#each part.commentPreviews.slice(0, 2) as text}<hx-li class="pis-mut"
											>“{text}”</hx-li
										>{/each}</hx-ul
								>{/if}
						{:else}<hx-span class="pis-mut">None open</hx-span>{/if}
					{/snippet}
				</DetailList>
			</hx-div>
		</hx-div>

		<hx-div class="pis-foot">
			<hx-button type="button" class="pis-btn" onclick={() => onOpenHistory?.(part)}>
				<HarnessIcon name="history" size={16} />History
			</hx-button>
			<hx-button type="button" class="pis-btn pri" onclick={() => onGoToPage?.(part)}
				>Go to page</hx-button
			>
		</hx-div>
	</hx-div>
</hx-div>
