<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import BuildBadge from './BuildBadge.svelte';
	import CommitBadge from './CommitBadge.svelte';
	import TestStatusBadge from './TestStatusBadge.svelte';
	import { formatCommitState } from './commitBuildFormat';
	import type { ProjectCommitBuildContext } from './partCommitBuild.types';
	import type { pageParts, PagePart } from '$reports/lib/projects-sessions/hub-home/pageContracts';

	let {
		pageId,
		groups,
		commitBuild,
		onSelectPart,
		onOpenRecommendations
	}: {
		pageId: string;
		groups: ReturnType<typeof pageParts>;
		commitBuild?: ProjectCommitBuildContext;
		onSelectPart: (part: PagePart, origin: HTMLElement, openHistory?: boolean) => void;
		onOpenRecommendations: (origin: HTMLElement) => void;
	} = $props();

	const pageData = $derived(commitBuild?.parts?.[pageId]);

	function partMark(id: string): { text: string; tone: string } | null {
		const entry = commitBuild?.parts?.[id];
		if (!entry) return null;
		if (entry.build?.status === 'not-built') return { text: 'not built', tone: 'neutral' };
		if (entry.commit && entry.commit.stateInfo.state !== 'main') {
			const formatted = formatCommitState(entry.commit.stateInfo);
			return { text: formatted.compactLabel, tone: formatted.tone };
		}
		return null;
	}
</script>

{#if pageData?.commit || pageData?.build || pageData?.test}
	<hx-section class="pc-status-head" aria-label="Page commit and build status">
		{#if pageData.commit}
			<CommitBadge
				commit={pageData.commit.commit}
				stateInfo={pageData.commit.stateInfo}
				variant="full"
				onOpenPr={commitBuild?.onOpenPr}
			/>
		{/if}
		{#if pageData.build}
			<hx-div class="pc-build-row">
				<BuildBadge data={pageData.build} variant="pill" />
				{#if pageData.build.builtCount != null && pageData.build.totalCount != null}
					<hx-span class="pc-build-meta">
						{pageData.build.builtCount} of {pageData.build.totalCount} parts built and connected
						{#if pageData.build.matchPercent != null}
							· looks {pageData.build.matchPercent}% like the prototype
						{/if}
					</hx-span>
				{/if}
			</hx-div>
			<hx-p class="pc-build-note">Parts behind main, on a branch, or not built yet are marked.</hx-p
			>
		{/if}
		{#if pageData.test}
			<TestStatusBadge data={pageData.test} variant="badge" />
		{/if}
	</hx-section>
{/if}

{#each groups as group}
	<hx-section>
		<hx-h3>{group.title} <hx-span>{group.hint}</hx-span></hx-h3>
		{#each group.sections as section}
			{#if section.title}<hx-p>{section.title}</hx-p>{/if}
			<hx-div class="part-buttons">
				{#each section.parts as part}
					{@const mark = partMark(part.id)}
					<hx-button
						type="button"
						data-contract={part.id}
						onclick={(event: MouseEvent) => onSelectPart(part, event.currentTarget as HTMLElement)}
					>
						{part.name}
						{#if mark}
							<hx-span class="pc-mark" data-tone={mark.tone}>{mark.text}</hx-span>
						{/if}
					</hx-button>
				{/each}
			</hx-div>
		{/each}
	</hx-section>
{/each}
<hx-button
	type="button"
	onclick={(event: MouseEvent) => onOpenRecommendations(event.currentTarget as HTMLElement)}
	>See all recommendations</hx-button
>

<style>
	.pc-status-head {
		display: grid;
		gap: var(--hx-space-8);
		padding: var(--hx-space-12);
	}
	.pc-build-row {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--hx-space-6) var(--hx-space-8);
	}
	.pc-build-meta,
	.pc-build-note {
		margin: 0;
		font-size: var(--hx-type-size-compact);
		color: var(--hx-color-text-muted);
	}
	.pc-mark {
		margin-inline-start: var(--hx-space-6);
		font-size: var(--hx-type-size-xs);
		font-weight: var(--hx-style-weight-semibold);
		color: var(--hx-color-text-muted);
	}
	.pc-mark[data-tone='warn'] {
		color: var(--hx-color-warning);
	}
	.pc-mark[data-tone='info'] {
		color: var(--hx-color-info);
	}
</style>
