<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import type { MapSummary } from '$reports/lib/projects-sessions/hub-home/PlansFactory';
	import type { HomePlan, HomeAgent } from '$reports/lib/projects-sessions/hub-home/hubHome.types';
	import { planCards } from '$reports/lib/projects-sessions/hub-home/PlansFactory';
	import '$reports/lib/styles/hub-home/opus-home.css';
	import WayfinderMap from './WayfinderMap.svelte';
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
	const ordered = $derived(summary.cards.toSorted((a, b) => Number(b.waiting) - Number(a.waiting)));
</script>

<hx-section class="oh-page" aria-label="Plans" data-harness-component="plans-page">
	{#if !plans}<hx-p role="status">Plans unavailable.</hx-p>
	{:else if !plans.length}<hx-p>No plans yet.</hx-p>
	{:else}
		<hx-p role="status"
			>{plans.length}
			{plans.length === 1 ? 'plan' : 'plans'} · {summary.waiting} waiting for you</hx-p
		>
		<hx-div class="cards">
			{#each ordered as card (card.plan.id)}<PlanCard {card} {open} />{/each}
		</hx-div>
	{/if}
	{#if maps?.size}<hx-div class="cards"
			>{#each [...maps.values()] as map (map.itemId)}<WayfinderMap {map} />{/each}</hx-div
		>{/if}
</hx-section>

<style>
	.cards {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--hx-space-14);
		align-items: start;
	}
</style>
