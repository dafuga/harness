<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import BuildBadge from './BuildBadge.svelte';
	import BuildProgress from './BuildProgress.svelte';
	import CommitBadge from './CommitBadge.svelte';
	import type {
		BuildBadgeData,
		BuildProgressData,
		CommitStateInfo,
		CommitSummary
	} from './commitBuild.types';
	import './PreviewMetaStrip.css';

	let {
		subject,
		platformName,
		commit,
		commitState,
		build,
		buildProgress,
		commitLine,
		buildLine,
		showCompare = false,
		onComparePage
	}: {
		subject: string;
		platformName?: string | null;
		commit?: CommitSummary | null;
		commitState?: CommitStateInfo | null;
		build?: BuildBadgeData | null;
		buildProgress?: BuildProgressData | null;
		commitLine?: Snippet;
		buildLine?: Snippet;
		showCompare?: boolean;
		onComparePage?: () => void;
	} = $props();

	const resolvedState = $derived<CommitStateInfo>(commitState ?? { state: 'main' });
	const buildContext = $derived(
		[
			`${subject}${platformName ? ` on ${platformName}` : ''}`,
			build?.builtPercent != null ? `${build.builtPercent}% built` : null,
			build?.matchPercent != null ? `${build.matchPercent}% match` : null,
			buildProgress ? `${buildProgress.title} ${buildProgress.percent}% built` : null
		]
			.filter(Boolean)
			.join(' · ')
	);
</script>

{#if commitLine || buildLine || commit || build || buildProgress}
	<hx-div class="pvcm" data-part="PreviewHeaderMeta">
		{#if commitLine}
			{@render commitLine()}
		{:else if commit}
			<hx-div class="pvcm-row">
				<CommitBadge variant="mini" {commit} stateInfo={resolvedState} />
				<hx-span class="pvcm-text">{commit.message}{commit.time ? ` · ${commit.time}` : ''}</hx-span>
			</hx-div>
		{/if}
		{#if buildLine}
			{@render buildLine()}
		{:else if build}
			<hx-div class="pvcm-row">
				<BuildBadge variant="pill" data={build} />
				<hx-span class="pvcm-text">{buildContext}</hx-span>
				{#if showCompare && onComparePage}
					<hx-button type="button" class="pvcm-link" onclick={onComparePage}>Compare</hx-button>
				{/if}
			</hx-div>
		{:else if buildProgress}
			<BuildProgress variant="inline" data={buildProgress} />
		{/if}
	</hx-div>
{/if}
