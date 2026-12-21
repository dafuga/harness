<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import BuildBadge from './BuildBadge.svelte';
	import CommitBadge from './CommitBadge.svelte';
	import TestStatusBadge from './TestStatusBadge.svelte';
	import type { BuildBadgeData } from './commitBuild.types';
	import type { PartCommitInfo } from './partCommitBuild.types';
	import type { TestStatusData } from './testRun.types';
	import './PartCardMeta.css';

	let {
		commit = null,
		build = null,
		test = null,
		revision
	}: {
		commit?: PartCommitInfo | null;
		build?: BuildBadgeData | null;
		test?: TestStatusData | null;
		revision?: string;
	} = $props();
</script>

{#if commit || build || test}
	<hx-div class="pcm-row">
		{#if commit}
			<CommitBadge commit={commit.commit} stateInfo={commit.stateInfo} variant="mini" />
		{:else if revision}
			<hx-span class="sub mono rev pcm-rev">{revision}</hx-span>
		{/if}
		{#if build}
			<BuildBadge data={build} variant="pill" />
		{/if}
		{#if test}
			<TestStatusBadge data={test} variant="pill" />
		{/if}
	</hx-div>
{:else if revision}
	<hx-span class="sub mono rev pcm-rev">{revision}</hx-span>
{/if}
