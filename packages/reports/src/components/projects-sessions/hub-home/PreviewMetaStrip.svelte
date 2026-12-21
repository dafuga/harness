<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import type { Snippet } from 'svelte';
	import { buildStatePill, commitStatePill } from './previewPlatform';
	import type { PreviewBuildSummary, PreviewCommitSummary } from './previewHeader.types';
	import './PreviewMetaStrip.css';

	let {
		subject,
		platformName,
		commit,
		build,
		commitLine,
		buildLine,
		showCompare = false,
		onComparePage
	}: {
		subject: string;
		platformName?: string | null;
		commit?: PreviewCommitSummary | null;
		build?: PreviewBuildSummary | null;
		commitLine?: Snippet;
		buildLine?: Snippet;
		showCompare?: boolean;
		onComparePage?: () => void;
	} = $props();

	const commitPill = $derived(commit ? commitStatePill(commit) : null);
	const buildPill = $derived(build ? buildStatePill(build) : null);
</script>

{#if commitLine || buildLine || commit || build}
	<hx-div class="pvcm" data-part="PreviewHeaderMeta">
		{#if commitLine}
			{@render commitLine()}
		{:else if commit && commitPill}
			<hx-div class="pvcm-row">
				<hx-code class="pvcm-sha">{commit.sha}</hx-code>
				<hx-span class="pvcm-text">{commit.message}{commit.time ? ` · ${commit.time}` : ''}</hx-span
				>
				<hx-span class={`pvcm-pill ${commitPill.tone}`}>{commitPill.label}</hx-span>
			</hx-div>
		{/if}
		{#if buildLine}
			{@render buildLine()}
		{:else if build && buildPill}
			<hx-div class="pvcm-row">
				<hx-span class={`pvcm-pill ${buildPill.tone}`}>{buildPill.shortLabel}</hx-span>
				<hx-span class="pvcm-text">
					{subject}{platformName ? ` on ${platformName}` : ''}{build.percentBuilt != null
						? ` · ${build.percentBuilt}% built`
						: ''}{build.matchPercent != null
						? ` · ${build.matchPercent}% match`
						: ''}{build.projectPercentBuilt != null
						? ` · ${build.projectName || subject} ${build.projectPercentBuilt}% built`
						: ''}
				</hx-span>
				{#if showCompare && onComparePage}
					<hx-button type="button" class="pvcm-link" onclick={onComparePage}>Compare</hx-button>
				{/if}
			</hx-div>
		{/if}
	</hx-div>
{/if}
