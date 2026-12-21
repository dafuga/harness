<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import Card from '../../explorer-ui/explorer-kit/Card.svelte';
	import Pill from '../../explorer-ui/explorer-kit/Pill.svelte';
	import ListRow from './ListRow.svelte';
	import type { BuildDesignMatchData } from './designMatch.types';

	let {
		match,
		onOpenPart,
		onOpenPr,
		onLand,
		onAccept,
		onRebuild
	}: {
		/** A build that missed the design match target after its last round. */
		match: BuildDesignMatchData;
		/** Opens a part's differences; rows are plain text without it. */
		onOpenPart?: (partId: string) => void;
		/** Opens the pull request. */
		onOpenPr?: (prNumber: number) => void;
		/** Each button shows only when its callback is given. */
		onLand?: () => void;
		onAccept?: () => void;
		onRebuild?: () => void;
	} = $props();

	const under = $derived(
		(match.parts ?? []).filter((part) => part.matchPercent < match.targetPercent).length
	);
</script>

<Card as="section" variant="module" tone="nrb" label="Needs review" component="needs-review-box">
	<hx-div class="nrb-head">
		<hx-h3>Design match missed the target</hx-h3>
		<Pill variant="compact" tone="warn">Needs review</Pill>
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
				<ListRow
					title={part.label}
					quietLine={`${Math.round(part.matchPercent)}% of ${match.targetPercent}% · ${part.differences} ${part.differences === 1 ? 'difference' : 'differences'} to decide`}
					dotColor={part.matchPercent < match.targetPercent ? 'warn' : 'ok'}
					open={onOpenPart ? () => onOpenPart(part.id) : undefined}
				/>
			{/each}
		</hx-div>
	{/if}
	<hx-h4>Rounds</hx-h4>
	{#each match.rounds as round (round.round)}
		<hx-div class="nrb-round">
			<hx-span
				><hx-strong class="nrb-round-name">Round {round.round}</hx-strong>
				{round.model ? `${round.model} · ` : ''}{Math.round(round.matchPercent)}%</hx-span
			>
			{#if round.summary}<hx-span class="nrb-quiet">{round.summary}</hx-span>{/if}
		</hx-div>
	{/each}
	{#if onLand || onAccept || onRebuild}
		<hx-div class="nrb-actions">
			{#if onLand}<hx-button type="button" class="nrb-btn" onclick={onLand}>↑ Land anyway</hx-button
				>{/if}
			{#if onAccept}<hx-button type="button" class="nrb-btn" onclick={onAccept}
					>Accept tolerance</hx-button
				>{/if}
			{#if onRebuild}<hx-button type="button" class="nrb-btn nrb-primary" onclick={onRebuild}
					>↻ Rebuild</hx-button
				>{/if}
		</hx-div>
		<hx-p class="nrb-quiet">
			Land anyway runs harness land{match.prNumber ? ` on PR #${match.prNumber}` : ''}: it tests the
			touched units, merges and records the miss here. Accept tolerance approves the open
			differences, so the test passes. Rebuild runs another round.
		</hx-p>
	{:else if match.manualLandCommand}
		<hx-p class="nrb-quiet">To land anyway: <hx-code>{match.manualLandCommand}</hx-code></hx-p>
	{/if}
</Card>

<style>
	:global(.nrb) {
		display: grid;
		gap: var(--hx-space-10);
		padding: var(--hx-space-14);
		border: var(--hx-border-thin) solid var(--hx-color-border);
		border-radius: var(--hx-radius-large);
		background: var(--hx-color-surface-raised);
		line-height: var(--hx-style-leading-normal);
		overflow-wrap: anywhere;
		text-align: left;
	}
	.nrb-head {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		gap: var(--hx-space-8);
	}
	:global(.nrb h3),
	:global(.nrb h4),
	:global(.nrb p) {
		margin: 0;
	}
	:global(.nrb h3) {
		font-size: var(--hx-type-size-md);
	}
	:global(.nrb h4) {
		margin-top: var(--hx-space-8);
		font-size: var(--hx-type-size-compact);
	}
	:global(.nrb .pill) {
		display: inline-block;
		padding: var(--hx-space-2) var(--hx-space-10);
		border-radius: var(--hx-radius-pill);
		font-size: var(--hx-type-size-xs);
		font-weight: var(--hx-style-weight-semibold);
	}
	:global(.nrb .pill.warn) {
		background: color-mix(in srgb, var(--hx-color-warning) 15%, transparent);
		color: var(--hx-color-warning);
	}
	:global(.nrb .pill.info) {
		background: var(--hx-color-info-soft);
		color: var(--hx-color-info);
	}
	.nrb-facts {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		gap: var(--hx-space-8) var(--hx-space-18);
		margin: 0;
		font-size: var(--hx-type-size-sm);
	}
	.nrb-facts :global(dt),
	.nrb-quiet {
		color: var(--hx-color-text-muted);
	}
	.nrb-facts :global(dd) {
		margin: 0;
		color: var(--hx-color-text);
	}
	.nrb-parts :global(.li) {
		display: flex;
		align-items: center;
		gap: var(--hx-space-12);
		padding: var(--hx-space-12) 0;
		border-top: var(--hx-border-thin) solid var(--hx-color-border);
	}
	.nrb-parts :global(.dot) {
		flex: none;
		width: var(--hx-space-8);
		height: var(--hx-space-8);
		margin: 0 var(--hx-space-4);
		border-radius: var(--hx-radius-pill);
		background: var(--hx-color-success);
	}
	.nrb-parts :global(.dot.warn) {
		background: var(--hx-color-warning);
	}
	.nrb-parts :global(button.t) {
		flex: 1;
		min-width: 0;
		padding: 0;
		border: 0;
		background: transparent;
		color: var(--hx-color-text);
		font: inherit;
		text-align: left;
		cursor: pointer;
	}
	.nrb-parts :global(button.t)::after {
		content: '›';
		float: right;
		margin-top: calc(var(--hx-space-22) * -1 - var(--hx-space-10));
		font-size: var(--hx-type-size-md);
	}
	.nrb-parts :global(span.t) {
		display: grid;
		flex: 1;
	}
	.nrb-parts :global(strong) {
		font-size: calc(var(--hx-type-size-sm) + var(--hx-border-thin) / 2);
		font-weight: var(--hx-style-weight-semibold);
	}
	.nrb-parts :global(.sub) {
		color: var(--hx-color-text-muted);
		font-size: var(--hx-type-size-compact);
	}
	.nrb-under {
		color: var(--hx-color-warning);
	}
	.nrb-round {
		display: grid;
		padding: var(--hx-space-10);
		border: var(--hx-border-thin) solid var(--hx-color-border);
		border-radius: var(--hx-radius-large);
		font-size: var(--hx-type-size-sm);
	}
	.nrb-round-name {
		margin-right: var(--hx-space-6);
	}
	.nrb-actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--hx-space-8);
	}
	.nrb-btn {
		min-height: var(--hx-space-36);
		padding: 0 var(--hx-space-16);
		border: var(--hx-border-thin) solid var(--hx-color-border);
		border-radius: var(--hx-radius-pill);
		background: transparent;
		color: var(--hx-color-text);
		font: inherit;
		font-size: var(--hx-type-size-sm);
		font-weight: var(--hx-style-weight-semibold);
		cursor: pointer;
	}
	.nrb-primary {
		background: var(--hx-color-primary);
		color: var(--hx-color-primary-contrast);
	}
	.nrb-link {
		padding: 0;
		border: 0;
		background: transparent;
		color: var(--hx-color-text-muted);
		font: inherit;
		text-decoration: underline;
		cursor: pointer;
	}
	.nrb-quiet {
		font-size: var(--hx-type-size-sm);
	}
</style>
