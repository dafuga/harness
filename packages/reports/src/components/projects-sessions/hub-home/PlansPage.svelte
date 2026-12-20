<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import type { MapSummary } from '$reports/lib/projects-sessions/hub-home/PlansFactory';
	import type { HomePlan, HomeAgent } from '$reports/lib/projects-sessions/hub-home/hubHome.types';
	import { planCards } from '$reports/lib/projects-sessions/hub-home/PlansFactory';
	import '$reports/lib/styles/hub-home/opus-home.css';
	import PlanCard from './PlanCard.svelte';
	let {
		maps,
		plans,
		agents,
		open
	}: {
		maps?: ReadonlyMap<string, MapSummary>;
		plans: HomePlan[] | null;
		agents: HomeAgent[] | null;
		open: (id: string) => void;
	} = $props();
	const summary = $derived(planCards(plans ?? [], agents ?? [], maps));
</script>

<hx-section
	class="oh-page"
	aria-label="Plans"
	data-harness-component="plans-page"
	data-part="PlansPage"
>
	{#if !plans}<hx-p role="status" class="summary">Plans unavailable.</hx-p>
	{:else if !plans.length}<hx-p class="summary">No plans yet.</hx-p>
	{:else}
		<hx-p role="status" class="summary"
			>{plans.length}
			{plans.length === 1 ? 'plan' : 'plans'} · {summary.waiting} waiting for you</hx-p
		>
		<hx-div class="cards">
			{#each summary.cards as card (card.plan.id)}<PlanCard {card} {open} />{/each}
		</hx-div>
	{/if}
</hx-section>

<style>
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
	@media (max-width: 760px) {
		.cards {
			gap: var(--hx-space-14);
		}
	}
</style>
