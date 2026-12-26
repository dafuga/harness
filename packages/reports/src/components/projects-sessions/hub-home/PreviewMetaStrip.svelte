<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import BuildBadge from './BuildBadge.svelte';
	import CommitBadge from './CommitBadge.svelte';
	import TestStatusBadge from './TestStatusBadge.svelte';
	import type {
		BuildBadgeData,
		BuildProgressData,
		CommitStateInfo,
		CommitSummary
	} from './commitBuild.types';
	import type { TestStatusData } from './testRun.types';
	import './PreviewMetaStrip.css';

	let {
		subject,
		platformName,
		commit,
		commitState,
		build,
		buildProgress,
		test,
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
		test?: TestStatusData | null;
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
			(build?.matchPercent ?? buildProgress?.matchPercent) != null
				? `${build?.matchPercent ?? buildProgress?.matchPercent}% match`
				: null,
			buildProgress ? `${buildProgress.title} ${buildProgress.percent}% built` : null
		]
			.filter(Boolean)
			.join(' · ')
	);
</script>

{#if commitLine || buildLine || commit || build || buildProgress || test}
	<hx-div class="pvcm" data-part="PreviewHeaderMeta">
		{#if commitLine}
			{@render commitLine()}
		{:else if commit || test}
			<hx-div class="pvcm-row">
				{#if commit}
					<CommitBadge variant="mini" {commit} stateInfo={resolvedState} />
					<hx-span class="pvcm-text">{commit.message}{commit.time ? ` · ${commit.time}` : ''}</hx-span>
				{/if}
				{#if test}<TestStatusBadge variant="pill" data={test} />{/if}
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
			<hx-div class="pvcm-row">
				<hx-span
					class="pvcm-pill"
					class:ok={buildProgress.percent >= 100}
					class:info={buildProgress.percent < 100}
				>{buildProgress.percent >= 100 ? 'Built' : `${buildProgress.percent}% built`}</hx-span>
				<hx-span class="pvcm-text">{buildContext}</hx-span>
			</hx-div>
		{/if}
	</hx-div>
{/if}
