<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import BuildBadge from './BuildBadge.svelte';
	import CommitBadge from './CommitBadge.svelte';
	import type { BuildBadgeData } from './commitBuild.types';
	import type { PartCommitInfo } from './partCommitBuild.types';
	import './PartCardMeta.css';

	let {
		commit = null,
		build = null,
		revision
	}: {
		commit?: PartCommitInfo | null;
		build?: BuildBadgeData | null;
		revision?: string;
	} = $props();
</script>

{#if commit || build}
	<hx-div class="pcm-row">
		{#if commit}
			<CommitBadge commit={commit.commit} stateInfo={commit.stateInfo} variant="mini" />
		{:else if revision}
			<hx-span class="sub mono rev pcm-rev">{revision}</hx-span>
		{/if}
		{#if build}
			<BuildBadge data={build} variant="pill" />
		{/if}
	</hx-div>
{:else if revision}
	<hx-span class="sub mono rev pcm-rev">{revision}</hx-span>
{/if}
