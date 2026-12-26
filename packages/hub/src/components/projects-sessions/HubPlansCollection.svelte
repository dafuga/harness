<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_kggjxuvm24 -->
<script lang="ts">
	import {
		plansCollection,
		visiblePlans,
		type workspaceReader
	} from './HubPlansCollection.model';
	import { linkedMaps, planCards } from '$reports/lib/projects-sessions/hub-home/plansView';
	import type { HomePlan, HomeAgent } from '$reports/lib/projects-sessions/hub-home/hubHome.types';
	import type { HomeLiveOverview } from '$reports/lib/projects-sessions/hub-home/homeLive.types';
	import PlanCard from '$reports/components/projects-sessions/hub-home/PlanCard.svelte';
	import EmptyMessage from '$reports/components/projects-sessions/hub-home/EmptyMessage.svelte';
	import '$reports/lib/styles/hub-home/opus-home.css';
	let {
		reader,
		plans,
		agents,
		overview,
		reviewCounts,
		openPlan,
		refresh,
		loading = false
	}: {
		reader: ReturnType<typeof workspaceReader>;
		plans: HomePlan[] | null;
		agents: HomeAgent[] | null;
		overview?: HomeLiveOverview | null;
		/** Open build reviews by plan ID, when supplied by the reader's workspace. */
		reviewCounts?: ReadonlyMap<string, number>;
		openPlan: (id: string) => void;
		refresh?: () => void;
		loading?: boolean;
	} = $props();
	const { spec } = plansCollection;
	const parts = $derived(
		plansCollection.bind({
			items: { PlanCard },
			messages: { EmptyMessage },
			open: { openPlan },
			retry: { refresh }
		})
	);
	const result = $derived(
		loading || !plans || !plansCollection.permits(reader)
			? null
			: planCards(
					visiblePlans(reader, plans),
					agents ?? [],
					linkedMaps(overview ?? undefined),
					reviewCounts
				)
	);
	const count = $derived(result?.cards.length ?? 0);
</script>

<hx-section
	class="oh-page"
	aria-label={spec.page}
	aria-busy={loading || undefined}
	data-harness-component="plans-page"
	data-part="PlansPage"
	data-engine-layout={spec.layout}
	data-query={spec.query.operation}
>
	<hx-div class="oh-heading">
		<hx-h2>{spec.page}</hx-h2>
		{#if loading}<hx-p role="status" class="summary">{spec.states.loading.text}</hx-p>
		{:else if result && count}<hx-p role="status" class="summary"
				>{count} {count === 1 ? 'plan' : 'plans'} · {result.waiting} waiting for you</hx-p
			>
		{:else}<hx-p class="summary" aria-hidden="true">&nbsp;</hx-p>{/if}
	</hx-div>
	{#if loading}
		<hx-div class="plans-skel" aria-hidden="true"
			>{#each Array(spec.states.loading.count) as _, i (i)}<hx-div class="plans-skel-card"
				></hx-div>{/each}</hx-div
		>
	{:else if !result}
		<hx-div class="plans-error"
			><parts.Message kind="error" {...spec.states.error} retry={parts.retry} /></hx-div
		>
	{:else if !count}
		<parts.Message {...spec.states.empty} />
	{:else}
		<hx-div class="cards">
			{#each result.cards as card (card.plan.id)}
				<parts.Item {card} open={parts.open} />
			{/each}
		</hx-div>
	{/if}
</hx-section>

<style>
	@media (max-width: 719px) {
		.oh-heading h2 {
			display: block;
			position: absolute;
			width: 1px;
			height: 1px;
			overflow: hidden;
			clip-path: inset(50%);
		}
	}
	section.oh-page .summary {
		font-size: var(--hx-type-size-compact);
		line-height: var(--hx-style-leading-snug);
		color: var(--oh-muted, var(--hx-color-text-muted));
	}
	.cards {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--hx-space-18);
		align-items: start;
	}
	.plans-skel {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: var(--hx-space-14);
	}
	.plans-skel-card {
		min-height: calc(var(--hx-space-96) + var(--hx-space-24));
		background: var(--hx-color-surface-raised);
		border: 0;
		border-radius: var(--hx-radius-sheet);
	}
	.plans-error :global(div[data-part='EmptyMessage'][data-kind='error']) {
		justify-items: start;
		gap: var(--hx-space-8);
		text-align: left;
		background: var(--hx-color-surface-raised);
		border-color: var(--oh-line, var(--hx-color-border));
		border-radius: var(--hx-radius-xlarge);
		color: var(--oh-muted, var(--hx-color-text-muted));
		padding: var(--hx-space-16);
	}
	@media (max-width: 760px) {
		.cards {
			gap: var(--hx-space-14);
		}
		.plans-skel {
			grid-template-columns: minmax(0, 1fr);
		}
	}
	@media (max-width: 640px) {
		.oh-heading .summary[aria-hidden] {
			display: none;
		}
		section.oh-page .summary {
			font-size: var(--hx-type-size-compact-plus);
			line-height: var(--hx-style-leading-normal);
		}
		.plans-error {
			margin-top: var(--hx-space-34);
		}
		section.oh-page > :global([data-part='EmptyMessage']) {
			margin-top: calc(var(--hx-space-20) + var(--hx-space-14));
		}
		.plans-error :global(div[data-part='EmptyMessage'][data-kind='error']) {
			padding-inline: var(--hx-space-16);
		}
		.plans-error :global(.em-text) {
			font-size: var(--hx-type-size-compact);
		}
	}
</style>
