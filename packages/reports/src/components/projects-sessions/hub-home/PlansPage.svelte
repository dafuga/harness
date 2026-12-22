<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import type { HomeLiveOverview } from '$reports/lib/projects-sessions/hub-home/homeLive.types';
	import type { HomePlan, HomeAgent } from '$reports/lib/projects-sessions/hub-home/hubHome.types';
	import { linkedMaps, planCards } from '$reports/lib/projects-sessions/hub-home/PlansFactory';
	import '$reports/lib/styles/hub-home/opus-home.css';
	import EmptyMessage from './EmptyMessage.svelte';
	import ItemCard from './ItemCard.svelte';
	import './PlansPage.css';
	import StatusLabel from './StatusLabel.svelte';
	import { formatModelName } from '$reports/lib/projects-sessions/hub-home/modelDisplayName';
	import { formatProjectName } from '$reports/lib/projects-sessions/hub-home/projectDisplayName';
	let {
		overview,
		plans,
		agents,
		open,
		loading = false,
		retry
	}: {
		overview?: HomeLiveOverview | null;
		plans: HomePlan[] | null;
		agents: HomeAgent[] | null;
		open: (id: string) => void;
		loading?: boolean;
		retry?: () => void;
	} = $props();
	const summary = $derived(planCards(plans ?? [], agents ?? [], linkedMaps(overview ?? undefined)));
	type Card = (typeof summary.cards)[number];
	const count = (n: number, word: string) => (n ? `${n} ${n === 1 ? word : word + 's'}` : null);
	const extras = (card: Card) =>
		[
			card.map ? 'Wayfinder map' : null,
			count(card.images, 'screenshot'),
			card.prototypeReady ? 'prototype ready' : null,
			count(card.comments, 'comment')
		]
			.filter((label) => label !== null)
			.join(' · ');
	const eye = 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zm10 3a3 3 0 1 0 0-6 3 3 0 0 0 0 6z';
</script>

<hx-section
	class="oh-page"
	aria-label="Plans"
	aria-busy={loading || undefined}
	data-harness-component="plans-page"
	data-part="PlansPage"
>
	{#if loading}
		<hx-div class="oh-heading"><hx-h2>Plans</hx-h2><hx-p role="status" class="summary">Loading…</hx-p></hx-div>
		<hx-div class="plans-skel" aria-hidden="true">
			{#each Array(6) as _, index (index)}
				<hx-div class="plans-skel-card"></hx-div>
			{/each}
		</hx-div>
	{:else if plans === null}
		<hx-div class="oh-heading"><hx-h2>Plans</hx-h2><hx-p class="summary" aria-hidden="true">&nbsp;</hx-p></hx-div>
		<hx-div class="plans-error">
			<EmptyMessage
				kind="error"
				title="This page could not load"
				text="The main Mac is not answering. Your tasks are safe."
				{retry}
			/>
		</hx-div>
	{:else if !plans.length}
		<hx-div class="oh-heading"><hx-h2>Plans</hx-h2><hx-p class="summary" aria-hidden="true">&nbsp;</hx-p></hx-div>
		<EmptyMessage title="No plans yet" text="Tell an agent what should be true at the end." />
	{:else}
		<hx-div class="oh-heading"><hx-h2>Plans</hx-h2><hx-p role="status" class="summary">{plans.length} {plans.length === 1 ? 'plan' : 'plans'} · {summary.waiting} waiting for you</hx-p></hx-div>
		<hx-div class="cards">
			{#each summary.cards as card (card.plan.id)}
				<ItemCard title={card.plan.title} onOpen={() => open(card.plan.id)}>
					{#snippet head()}
						{#if card.plan.project}
							<StatusLabel label={formatProjectName(card.plan.project)} tone="neutral" />
						{/if}
						<StatusLabel
							state={card.status}
							label={[formatModelName(card.model), card.status].filter(Boolean).join(' · ')}
						/>
						{#if card.toReview}
							<StatusLabel tone="warn" icon={eye} label={count(card.toReview, 'build') + ' to review'} />
						{/if}
					{/snippet}
					{#snippet labels()}
						{@const progress = card.progress}
						{#if progress.kind === 'map' || card.plan.total > 0}
							<hx-span class="plan-progress">
								{#if progress.kind !== 'map'}
									<hx-span class="plan-track" aria-hidden="true">
										<hx-span
											data-field="step-progress"
											style:width={Math.min(100, (100 * card.plan.done) / card.plan.total) + '%'}
										></hx-span>
									</hx-span>
								{:else if !progress.draft && progress.segments.length}
									<hx-span
										class="plan-segments"
										data-field="map-progress"
										role="img"
										aria-label={`${progress.done} of ${progress.total} tickets done`}
									>
										{#each progress.segments as state, index (index)}
											<hx-span data-segment={state}></hx-span>
										{/each}
									</hx-span>
								{/if}
								<hx-span class="plan-progress-text">{progress.text}</hx-span>
							</hx-span>
						{/if}
						{#if extras(card)}<hx-span class="plan-extras">{extras(card)}</hx-span>{/if}
					{/snippet}
				</ItemCard>
			{/each}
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
		.oh-heading:has([aria-hidden]) {
			display: none;
		}
		section.oh-page .summary {
			font-size: var(--hx-type-size-compact-plus);
			line-height: var(--hx-style-leading-normal);
		}
		.plans-error {
			margin-top: var(--hx-space-34);
		}
		section.oh-page > :global([data-part="EmptyMessage"]) {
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
