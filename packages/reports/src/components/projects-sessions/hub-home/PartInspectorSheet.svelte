<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<!-- @harness-uid u_3aoxrxjper -->
<script lang="ts">
	import DetailList from '../../shared-primitives/DetailList.svelte';
	import HarnessIcon from '../../explorer-ui/HarnessIcon.svelte';
	import { iconFor } from '$reports/lib/projects-sessions/hub-home/PlatformsFactory';
	import { buildStatePill, commitStatePill } from './previewPlatform';
	import type { PartInspectorSheetProps } from './PartInspectorSheet.types';
	import './PartInspectorSheet.css';

	let {
		part,
		platformName,
		platformNote,
		platformBuiltPercent,
		commitBadge,
		buildBadge,
		onClose,
		onOpenHistory,
		onGoToPage
	}: PartInspectorSheetProps = $props();

	const commitPill = $derived(part.commit ? commitStatePill(part.commit) : null);
	const buildPill = $derived(buildStatePill(part.build ?? { state: 'none' }));
	const note = $derived(platformNote ?? part.platformNote ?? null);
	const builtPct = $derived(platformBuiltPercent ?? part.platformBuiltPercent ?? null);
	const testsOk = $derived(part.tests ? part.tests.passed === part.tests.total : false);
	const openCount = $derived(part.openCommentCount ?? part.commentPreviews?.length ?? 0);
	const safePrUrl = $derived(
		part.commit?.pullRequestUrl && /^https?:\/\//.test(part.commit.pullRequestUrl)
			? part.commit.pullRequestUrl
			: null
	);
	const detailRows = $derived([
		'Built',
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

			{#if part.summary}
				<hx-p class="pis-mut">{part.summary}</hx-p>
			{/if}

			{#if commitBadge}
				{@render commitBadge()}
			{:else if part.commit && commitPill}
				<hx-div class="pis-cbx">
					<hx-div class="pis-row nw">
						<hx-code class="pis-code">{part.commit.sha}</hx-code>
						<hx-strong title={part.commit.message}>{part.commit.message}</hx-strong>
					</hx-div>
					<hx-div class="pis-row">
						<hx-span class="pis-mut">
							{[part.commit.author, part.commit.time].filter(Boolean).join(' · ') ||
								'Recorded commit'}
						</hx-span>
						<hx-span class="pis-spacer"></hx-span>
						<hx-span class={`pis-pill ${commitPill.tone}`}>{commitPill.label}</hx-span>
						{#if safePrUrl && part.commit.pullRequestNumber}
							<hx-a href={safePrUrl} target="_blank" rel="noopener noreferrer">
								PR #{part.commit.pullRequestNumber}
							</hx-a>
						{/if}
					</hx-div>
				</hx-div>
			{:else}
				<hx-div class="pis-cbx">
					<hx-span class="pis-mut">Commit not recorded</hx-span>
				</hx-div>
			{/if}

			<hx-div class="pis-dl-wrap">
				<DetailList rows={detailRows} rowKey={(row) => row} grouped={false}>
					{#snippet label(row)}{row}{/snippet}
					{#snippet children(row)}
						{#if row === 'Built'}
							{#if buildBadge}
								{@render buildBadge()}
							{:else}
								<hx-span class={`pis-pill ${buildPill.tone}`}>{buildPill.label}</hx-span>
								{#if part.build?.percentBuilt != null}
									<hx-span class="pis-mut"> {part.build.percentBuilt}% of its parts</hx-span>
								{/if}
								{#if part.build?.matchPercent != null}
									<hx-span class="pis-mut"> · {part.build.matchPercent}% match</hx-span>
								{/if}
							{/if}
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
							{:else}
								<hx-span class="pis-mut">Not recorded</hx-span>
							{/if}
						{:else if row === 'Factories'}
							{part.factories?.join(', ')}
						{:else if platformName && row === `On ${platformName}`}
							{#if note}
								<hx-span class="pis-warn-t">{note}</hx-span>
							{:else}
								<hx-span class="pis-ok-t">Runs here</hx-span>
								{#if builtPct != null}
									<hx-span class="pis-mut">
										· {builtPct}% of the page built for {platformName}</hx-span
									>
								{/if}
							{/if}
						{:else if row === 'Tests'}
							{#if part.tests}
								<hx-span class={testsOk ? 'pis-ok-t' : 'pis-warn-t'}>
									{part.tests.passed} of {part.tests.total} passed
								</hx-span>
								{#if part.tests.sha}
									<hx-span class="pis-mut"> on {part.tests.sha}</hx-span>
								{/if}
							{:else}
								<hx-span class="pis-mut">Not recorded</hx-span>
							{/if}
						{:else if openCount > 0}
							<hx-span>{openCount} {openCount === 1 ? 'open comment' : 'open comments'}</hx-span>
							{#if part.commentPreviews?.length}
								<hx-ul class="pis-comments">
									{#each part.commentPreviews.slice(0, 2) as text}
										<hx-li class="pis-mut">“{text}”</hx-li>
									{/each}
								</hx-ul>
							{/if}
						{:else}
							<hx-span class="pis-mut">None open</hx-span>
						{/if}
					{/snippet}
				</DetailList>
			</hx-div>
		</hx-div>

		<hx-div class="pis-foot">
			<hx-button type="button" class="pis-btn" onclick={() => onOpenHistory?.(part)}>
				<HarnessIcon name="history" size={16} />
				History
			</hx-button>
			<hx-button type="button" class="pis-btn pri" onclick={() => onGoToPage?.(part)}>
				Go to page
			</hx-button>
		</hx-div>
	</hx-div>
</hx-div>
