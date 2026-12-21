<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import type { OpenBranch, OpenBranchesProps } from './OpenBranch.types';
	let { branches, onOpen }: OpenBranchesProps = $props();
	let showAll = $state(false);
	const visible = $derived(showAll ? branches : branches.slice(0, 4));
	const untested = $derived(branches.filter((b) => b.notTested).length);
	const parts = (n: number) => `${n} part${n === 1 ? '' : 's'}`;
	function subline(b: OpenBranch) {
		if (b.testingNow) return 'Testing now';
		if (!b.notTested) return 'Tested on the head';
		const behind = b.commitsBehind
			? `, ${b.commitsBehind} commit${b.commitsBehind === 1 ? '' : 's'} behind`
			: '';
		return `${parts(b.notTested)} not tested on the head${behind}`;
	}
</script>

{#if branches.length}
	<hx-section class="pf-box ob-box" data-part="OpenBranches" aria-label="Open branches">
		<hx-div class="ob-head">
			<hx-h3>Open branches</hx-h3>
			<hx-span class="ob-muted"
				>{branches.length} open · {untested} with parts not tested on the head</hx-span
			>
		</hx-div>
		<hx-div>
			{#each visible as b (b.branch)}
				<hx-button type="button" class="ob-row" onclick={() => onOpen?.(b)}>
					<hx-span class="pd-pill" data-tone="info">{b.branch}</hx-span>
					<hx-span class="ob-main">
						<hx-strong>{parts(b.partsChanged)} changed · last tested {b.lastTestedSha}</hx-strong>
						<hx-span class="ob-sub">{subline(b)}</hx-span>
					</hx-span>
					<hx-span class="ob-next" aria-hidden="true">›</hx-span>
				</hx-button>
			{/each}
		</hx-div>
		{#if branches.length > 4}
			<hx-div class="pf-row">
				<hx-button type="button" class="ob-toggle" onclick={() => (showAll = !showAll)}
					>{showAll ? 'Show fewer' : `Show all ${branches.length}`}</hx-button
				>
			</hx-div>
		{/if}
	</hx-section>
{/if}

<style>
	.ob-head {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: var(--hx-space-4) var(--hx-space-8);
		margin-bottom: var(--hx-space-6);
	}
	.ob-muted,
	.ob-sub {
		color: var(--hx-color-text-muted);
		font-size: var(--hx-type-size-compact);
	}
	.ob-row {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr) auto;
		align-items: center;
		gap: var(--hx-space-12);
		width: 100%;
		min-height: 44px;
		padding: var(--hx-space-14) 0;
		border: 0;
		border-top: var(--hx-border-thin) solid var(--oh-line, var(--hx-color-border));
		background: transparent;
		color: inherit;
		font: inherit;
		text-align: left;
		cursor: pointer;
	}
	.ob-main {
		display: grid;
		gap: var(--hx-space-2);
		min-width: 0;
		font-size: var(--hx-type-size-sm);
		line-height: var(--hx-style-leading-snug);
	}
	.ob-next {
		color: var(--hx-color-text-muted);
	}
	.ob-row .pd-pill {
		font-size: var(--hx-type-size-xs);
		line-height: var(--hx-style-leading-snug);
	}
	.ob-toggle {
		background: var(--hx-color-surface-raised);
		color: inherit;
	}
	@media (max-width: 600px) {
		.ob-row {
			gap: var(--hx-space-8);
			padding: var(--hx-space-8) 0;
		}
	}
</style>
