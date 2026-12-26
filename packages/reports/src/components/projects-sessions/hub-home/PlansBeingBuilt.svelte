<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import type { PlanBeingBuilt } from '$reports/lib/projects-sessions/hub-home/projectOverviewData';
	import ListRow from './ListRow.svelte';

	const SHOWN = 4;
	let { plans }: { plans: readonly PlanBeingBuilt[] } = $props();
	let showAll = $state(false);
	const visible = $derived(showAll ? plans : plans.slice(0, SHOWN));
</script>

{#if plans.length}
	<hx-section
		class="oh-group"
		data-part="PlansBeingBuilt"
		data-harness-component="plans-being-built"
		aria-label="Plans being built"
	>
		<hx-div class="pbb-head">
			<hx-h2>Plans being built</hx-h2>
			<hx-span class="pbb-count">{plans.length} in progress</hx-span>
		</hx-div>
		<hx-div class="pbb-rows">
			{#each visible as plan (plan.id)}<ListRow
					title={plan.title}
					quietLine={plan.quietLine}
				/>{/each}
		</hx-div>
		{#if plans.length > SHOWN}
			<hx-button
				type="button"
				class="pbb-toggle"
				aria-expanded={showAll}
				onclick={() => (showAll = !showAll)}
				>{showAll ? 'Show fewer' : `Show all ${plans.length}`}</hx-button
			>
		{/if}
	</hx-section>
{/if}

<style>
	.pbb-head {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: var(--hx-space-4) var(--hx-space-8);
		margin-bottom: var(--hx-space-8);
	}
	.pbb-head h2 {
		margin: 0;
		font-size: var(--hx-type-size-md);
		font-weight: var(--hx-style-weight-semibold);
	}
	.pbb-count {
		color: var(--hx-color-text-muted);
		font-size: var(--hx-type-size-compact);
	}
	.pbb-rows {
		border-top: var(--hx-border-thin) solid var(--oh-line, var(--hx-color-border));
	}
	.pbb-toggle {
		margin-top: var(--hx-space-8);
		min-height: 32px;
		padding: 0 var(--hx-space-12);
		border: 0;
		border-radius: var(--hx-radius-pill);
		background: var(--oh-line, var(--hx-color-surface-raised));
		color: inherit;
		font: inherit;
		font-size: var(--hx-type-size-compact);
		font-weight: var(--hx-style-weight-semibold);
		cursor: pointer;
	}
	@media (max-width: 760px) {
		.pbb-toggle {
			min-height: 44px;
		}
	}
</style>
