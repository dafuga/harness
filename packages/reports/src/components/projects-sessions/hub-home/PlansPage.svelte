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
		<hx-p role="status" class="summary">Loading…</hx-p>
		<hx-div class="plans-skel" aria-hidden="true">
			{#each Array(6) as _, index (index)}
				<hx-div class="plans-skel-card"></hx-div>
			{/each}
		</hx-div>
	{:else if plans === null}
		<hx-div class="plans-error">
			<EmptyMessage
				kind="error"
				title="This page could not load"
				text="The main Mac is not answering. Your tasks are safe."
				{retry}
			/>
		</hx-div>
	{:else if !plans.length}
		<EmptyMessage title="No plans yet" text="Tell an agent what should be true at the end." />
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
	.plans-error :global([data-part='EmptyMessage']) {
		justify-items: start;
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
		:global(.hs-shell[data-page="plans"] .hs-content) {
			gap: 8px;
		}
		:global(.hs-shell[data-page="plans"] .hs-content > .hs-page-head) {
			box-sizing: border-box;
			width: auto;
			height: 58px;
			margin: -8px -16px 0;
			padding: 10px 16px 4px;
		}
		:global(.hs-shell[data-page="plans"] .hs-content > .hs-page-head .hs-page-title) {
			font-size: 17.5px;
			font-weight: 700;
			line-height: 1.5;
		}
		section.oh-page .summary {
			font-size: 13.5px;
			line-height: 1.5;
		}
		.plans-error {
			margin-top: calc(20px + 14px);
		}
		section.oh-page > :global([data-part="EmptyMessage"]) {
			margin-top: calc(20px + 14px);
		}
	}
</style>
