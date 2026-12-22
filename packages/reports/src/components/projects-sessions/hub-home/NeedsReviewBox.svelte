<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<!-- @harness-uid u_kq3a362ldg -->
<script lang="ts">
	import Card from '../../explorer-ui/explorer-kit/Card.svelte';
	import Pill from '../../explorer-ui/explorer-kit/Pill.svelte';
	import ListRow from './ListRow.svelte';
	import type { ListNotice } from './listRow.types';
	import type { BuildDesignMatchData } from './designMatch.types';
	import './NeedsReviewBox.css';

	let {
		match,
		onOpenPart,
		onOpenPr,
		onLand,
		onAccept,
		onRebuild,
		compact = false,
		notice
	}: {
		/** A build that missed the design match target after its last round. */
		match?: BuildDesignMatchData | null;
		/** Draws only the pill, for a card or a row. */
		compact?: boolean;
		notice?: ListNotice;
		/** Opens a part's differences; rows are plain text without it. */
		onOpenPart?: (partId: string) => void;
		/** Opens the pull request. */
		onOpenPr?: (prNumber: number) => void;
		/** Each button shows only when its callback is given. */
		onLand?: () => void;
		onAccept?: () => void;
		onRebuild?: () => void;
	} = $props();

	const ICONS = {
		eye: 'M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Zm9.5 2.8a2.8 2.8 0 1 0 0-5.6 2.8 2.8 0 0 0 0 5.6Z',
		ok: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17Zm-3.5 8.7 2.4 2.4 4.6-5',
		up: 'M12 19V5m-6 6 6-6 6 6',
		redo: 'M20 12a8 8 0 1 1-2.4-5.7M20 4v4.5h-4.5',
		next: 'm9.5 5 7 7-7 7'
	};

	const under = $derived(
		(match?.parts ?? []).filter((part) => part.matchPercent < match!.targetPercent).length
	);
</script>

{#snippet icon(name: keyof typeof ICONS)}
	<hx-svg
		class="nrb-icon"
		viewBox="0 0 24 24"
		fill="none"
		stroke="currentColor"
		stroke-width="1.8"
		aria-hidden="true"><hx-svg-path d={ICONS[name]} /></hx-svg
	>
{/snippet}

{#if compact}
	<hx-span class="nrb-pill" data-part="NeedsReviewBox" data-harness-component="needs-review-box">
		<Pill variant="compact" tone="warn"
			>{#if notice?.loading}<hx-span class="nrb-wait" aria-label="Loading"
				></hx-span>{:else if notice?.error}<hx-span class="nrb-quiet">Could not load</hx-span
				>{:else if match === null}<hx-span class="nrb-quiet">Nothing here yet</hx-span
				>{:else}{@render icon('eye')}Needs review{/if}</Pill
		>
	</hx-span>
{:else if match}
	<Card as="section" variant="module" tone="nrb" label="Needs review" component="needs-review-box">
		<hx-div class="nrb-head">
			<hx-h3>Design match missed the target</hx-h3>
			<Pill variant="compact" tone="warn">{@render icon('eye')}Needs review</Pill>
		</hx-div>
		<hx-dl class="nrb-facts">
			<hx-dt>Design match</hx-dt>
			<hx-dd
				><hx-strong class="nrb-under">{Math.round(match.finalMatchPercent)}%</hx-strong> · target
				{match.targetPercent}%{under
					? ` · ${under} ${under === 1 ? 'part' : 'parts'} under`
					: ''}</hx-dd
			>
			{#if match.model}
				<hx-dt>Model</hx-dt>
				<hx-dd>{match.model}</hx-dd>
			{/if}
			{#if match.planTitle || match.branch || match.prNumber}
				<hx-dt>{match.planTitle ? 'Plan' : 'Branch'}</hx-dt>
				<hx-dd>
					{#if match.planTitle || match.branch}<Pill variant="compact" tone="info"
							>{match.planTitle ?? match.branch}</Pill
						>{/if}
					{#if match.prNumber}
						{#if onOpenPr}
							<hx-button type="button" class="nrb-link" onclick={() => onOpenPr(match.prNumber!)}
								>PR #{match.prNumber}</hx-button
							>
						{:else}<hx-span>PR #{match.prNumber}</hx-span>{/if}
					{/if}
				</hx-dd>
			{/if}
		</hx-dl>
		{#if match.parts?.length}
			<hx-h4>Each part</hx-h4>
			<hx-div class="nrb-parts">
				{#each match.parts as part (part.id)}
					{@const met = part.matchPercent >= match.targetPercent}
					<ListRow title={part.label} open={onOpenPart ? () => onOpenPart(part.id) : undefined}>
						{#snippet meta()}
							<hx-span class="sub"
								><hx-span class={met ? 'nrb-met' : 'nrb-under'}
									>{Math.round(part.matchPercent)}%</hx-span
								>
								of {match.targetPercent}% · {part.differences}
								{part.differences === 1 ? 'difference' : 'differences'} to decide</hx-span
							>
						{/snippet}
						{#snippet actions()}
							<hx-span class={met ? 'nrb-met nrb-mark' : 'nrb-under nrb-mark'}
								>{@render icon(met ? 'ok' : 'eye')}</hx-span
							>
							{#if onOpenPart}<hx-span class="nrb-next">{@render icon('next')}</hx-span>{/if}
						{/snippet}
					</ListRow>
				{/each}
			</hx-div>
		{/if}
		<hx-h4>Rounds</hx-h4>
		<hx-div class="nrb-rounds">
			{#each match.rounds as round (round.round)}
				<hx-div class="nrb-round">
					<hx-span
						><hx-strong class="nrb-round-name">Round {round.round}</hx-strong>
						{round.model ? `${round.model} · ` : ''}{Math.round(round.matchPercent)}%</hx-span
					>
					{#if round.summary}<hx-span class="nrb-quiet">{round.summary}</hx-span>{/if}
				</hx-div>
			{/each}
		</hx-div>
		{#if onLand || onAccept || onRebuild}
			<hx-div class="nrb-actions">
				{#if onLand}<hx-button type="button" class="nrb-btn" onclick={onLand}
						>{@render icon('up')}Land anyway</hx-button
					>{/if}
				{#if onAccept}<hx-button type="button" class="nrb-btn" onclick={onAccept}
						>{@render icon('ok')}Accept tolerance</hx-button
					>{/if}
				{#if onRebuild}<hx-button type="button" class="nrb-btn nrb-primary" onclick={onRebuild}
						>{@render icon('redo')}Rebuild</hx-button
					>{/if}
			</hx-div>
			<hx-p class="nrb-quiet">
				Land anyway runs <hx-code>harness land</hx-code>{match.prNumber
					? ` on PR #${match.prNumber}`
					: ''}: it tests the touched units, merges and records the miss here. Accept tolerance
				approves the open differences, so the test passes. Rebuild runs another round.
			</hx-p>
		{:else if match.manualLandCommand}
			<hx-p class="nrb-quiet">To land anyway: <hx-code>{match.manualLandCommand}</hx-code></hx-p>
		{/if}
	</Card>
{/if}

<style>
	.nrb-pill {
		display: inline-flex;
		line-height: var(--hx-style-leading-normal);
	}
	.nrb-pill :global(svg) {
		display: inline-block;
		width: 14px;
		height: 14px;
		margin-right: var(--hx-space-4);
		vertical-align: -4px;
	}
	.nrb-pill :global(:has(> .nrb-wait)) {
		line-height: 0;
	}
	.nrb-pill > :global(:not(:has(.nrb-wait))) {
		min-height: calc(var(--hx-space-22) + var(--hx-border-thin));
		align-items: center;
	}
	.nrb-pill > :global(:has(> .nrb-quiet)) {
		min-height: calc(var(--hx-space-22) + var(--hx-space-4));
	}
	.nrb-quiet {
		color: var(--hx-color-text-muted);
		font-size: var(--hx-type-size-compact-plus);
	}
	.nrb-wait {
		display: block;
		width: 97px;
		height: 15px;
	}
	@media (min-width: 1051px) {
		.nrb-pill > :global(:has(> .nrb-quiet)) {
			min-height: calc(var(--hx-space-22) + var(--hx-space-3));
		}
	}
</style>
