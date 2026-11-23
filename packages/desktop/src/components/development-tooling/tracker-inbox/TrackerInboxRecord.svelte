<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_trkinbox13 -->
<script lang="ts">
	import type { InboxDetail } from '../../../models/development-tooling/TrackerInbox.types';
	import { flagQuestion } from '../../../lib/development-tooling/tracker-inbox/trackerInbox';
	import HtmlH3 from '$shared/shared-primitives/atoms/HtmlH3.svelte';
	import HtmlLi from '$shared/shared-primitives/atoms/HtmlLi.svelte';
	import HtmlP from '$shared/shared-primitives/atoms/HtmlP.svelte';
	import HtmlSection from '$shared/shared-primitives/atoms/HtmlSection.svelte';
	import HtmlSpan from '$shared/shared-primitives/atoms/HtmlSpan.svelte';
	import HtmlUl from '$shared/shared-primitives/atoms/HtmlUl.svelte';

	let { detail }: { detail: InboxDetail } = $props();

	function runTime(stamp: number | null): string {
		return stamp === null ? '' : new Date(stamp).toLocaleString();
	}
</script>

{#if detail.flag}
	<HtmlSection class="flag" data-flag-state={detail.flag.state}>
		<HtmlH3>{detail.flag.state === 'open' ? 'Waiting on you' : 'Flag answered'}</HtmlH3>
		<HtmlP>{flagQuestion(detail.flag)}</HtmlP>
	</HtmlSection>
{/if}

<HtmlSection>
	<HtmlH3>Runs</HtmlH3>
	{#if detail.runs.length === 0}
		<HtmlP class="meta">No runs are on this phone for this item.</HtmlP>
	{:else}
		<HtmlUl class="plain">
			{#each detail.runs as run (run.origin + run.id)}
				<HtmlLi>
					<HtmlSpan class="state">{run.state}</HtmlSpan>
					{#if run.outcome}<HtmlSpan>· {run.outcome}</HtmlSpan>{/if}
					<HtmlSpan class="meta">{runTime(run.endedAt ?? run.startedAt ?? run.queuedAt)}</HtmlSpan>
				</HtmlLi>
			{/each}
		</HtmlUl>
	{/if}
</HtmlSection>

<HtmlSection>
	<HtmlH3>Notes</HtmlH3>
	{#if detail.notes.length === 0}
		<HtmlP class="meta">No notes are on this phone for this item.</HtmlP>
	{:else}
		<HtmlUl class="plain">
			{#each detail.notes as note (note.id)}
				<HtmlLi>
					<HtmlSpan class="meta">{note.author} · {note.at}</HtmlSpan>
					<HtmlP>{note.text}</HtmlP>
				</HtmlLi>
			{/each}
		</HtmlUl>
	{/if}
</HtmlSection>

<style>
	:global(.flag) {
		border-left: var(--hx-border-thick) solid var(--hx-color-primary);
		padding-left: var(--hx-space-8);
	}
	:global(.plain) {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: var(--hx-space-6);
	}
	:global(.meta) {
		color: var(--hx-color-text-muted);
		font-size: var(--hx-type-size-xs);
		margin: 0;
	}
	:global(.state) {
		font-weight: var(--hx-style-weight-semibold);
	}
</style>
