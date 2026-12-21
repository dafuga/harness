<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import type { MapSummary } from '$reports/lib/projects-sessions/hub-home/PlansFactory';
	import type { HomePlan, HomeAgent } from '$reports/lib/projects-sessions/hub-home/hubHome.types';
	import { planCards } from '$reports/lib/projects-sessions/hub-home/PlansFactory';
	import '$reports/lib/styles/hub-home/opus-home.css';
	import EmptyMessage from './EmptyMessage.svelte';
	import PlanCard from './PlanCard.svelte';
	let {
		maps,
		plans,
		agents,
		open,
		loading = false,
		retry
	}: {
		maps?: ReadonlyMap<string, MapSummary>;
		plans: HomePlan[] | null;
		agents: HomeAgent[] | null;
		open: (id: string) => void;
		loading?: boolean;
		retry?: () => void;
	} = $props();
	const summary = $derived(planCards(plans ?? [], agents ?? [], maps));
</script>

<hx-section
	class="oh-page"
	aria-label="Plans"
	aria-busy={loading || undefined}
	data-harness-component="plans-page"
	data-part="PlansPage"
>
	{#if loading}
		<hx-p role="status" class="summary">Loading plans…</hx-p>
		<hx-div class="plans-skel" aria-hidden="true">
			{#each Array(3) as _, index (index)}
				<hx-div class="plans-skel-card">
					<hx-span class="plans-skel-bar plans-skel-pills"></hx-span>
					<hx-span class="plans-skel-bar plans-skel-title"></hx-span>
					<hx-span class="plans-skel-bar plans-skel-meter"></hx-span>
				</hx-div>
			{/each}
		</hx-div>
	{:else if plans === null}
		<EmptyMessage
			kind="error"
			title="Plans unavailable"
			text="Plans could not be loaded from this computer."
			{retry}
		/>
	{:else if !plans.length}
		<EmptyMessage title="No plans yet" text="New plans will show up here." />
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
	.cards,
	.plans-skel {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--hx-space-18);
		align-items: start;
	}
	.plans-skel-card {
		display: grid;
		gap: var(--hx-space-12);
		padding: var(--hx-space-16);
		background: var(--oh-card, var(--hx-color-surface));
		border: var(--hx-border-thin) solid var(--oh-line, var(--hx-color-border));
		border-radius: var(--hx-radius-xlarge);
	}
	.plans-skel-bar {
		border-radius: var(--hx-radius-pill);
		background: var(--oh-line, var(--hx-color-border));
	}
	.plans-skel-pills {
		width: 38%;
		height: var(--hx-space-20);
	}
	.plans-skel-title {
		width: 55%;
		height: var(--hx-space-18);
	}
	.plans-skel-meter {
		width: 80%;
		height: var(--hx-space-7);
	}
	@media (max-width: 760px) {
		.cards {
			gap: var(--hx-space-14);
		}
	}
</style>
