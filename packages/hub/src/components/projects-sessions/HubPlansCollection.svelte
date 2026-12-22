<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_kggjxuvm24 -->
<script lang="ts">
	import {
		plansCollection,
		visiblePlans,
		type workspaceReader
	} from '../../lib/projects-sessions/hubPlansCollection';
	import { linkedMaps, planCards } from '$reports/lib/projects-sessions/hub-home/PlansFactory';
	import type { HomePlan, HomeAgent } from '$reports/lib/projects-sessions/hub-home/hubHome.types';
	import type { HomeLiveOverview } from '$reports/lib/projects-sessions/hub-home/homeLive.types';
	import ItemCard from '$reports/components/projects-sessions/hub-home/ItemCard.svelte';
	import StatusLabel from '$reports/components/projects-sessions/hub-home/StatusLabel.svelte';
	import Meter from '$reports/components/projects-sessions/hub-home/Meter.svelte';
	import { formatModelName } from '$reports/lib/projects-sessions/hub-home/modelDisplayName';
	import { formatProjectName } from '$reports/lib/projects-sessions/hub-home/projectDisplayName';
	import EmptyMessage from '$reports/components/projects-sessions/hub-home/EmptyMessage.svelte';
	import '$reports/lib/styles/hub-home/opus-home.css';
	let {
		reader,
		plans,
		agents,
		overview,
		openPlan,
		refresh,
		loading = false
	}: {
		reader: ReturnType<typeof workspaceReader>;
		plans: HomePlan[] | null;
		agents: HomeAgent[] | null;
		overview?: HomeLiveOverview | null;
		openPlan: (id: string) => void;
		refresh?: () => void;
		loading?: boolean;
	} = $props();
	const { spec } = plansCollection;
	const parts = $derived(
		plansCollection.bind({
			items: { ItemCard },
			messages: { EmptyMessage },
			open: { openPlan },
			retry: { refresh }
		})
	);
	const result = $derived(
		loading || !plans || !plansCollection.permits(reader)
			? null
			: planCards(visiblePlans(reader, plans), agents ?? [], linkedMaps(overview ?? undefined))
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
				{@const progress = card.progress}
				{@const extra = [
					card.map && 'Wayfinder map',
					card.images > 0 && card.images + ' screenshot' + (card.images === 1 ? '' : 's'),
					card.prototypeReady && 'prototype ready',
					card.comments > 0 && card.comments + ' comment' + (card.comments === 1 ? '' : 's')
				]
					.filter(Boolean)
					.join(' · ')}
				<hx-div class="plan" data-harness-component="plan-card">
					<parts.Item title={card.plan.title} onOpen={() => parts.open(card.plan.id)}>
						{#snippet head()}
							{#if card.plan.project}<StatusLabel
									label={formatProjectName(card.plan.project)}
								/>{/if}
							<StatusLabel
								state={card.status}
								label={[formatModelName(card.model), card.status].filter(Boolean).join(' · ')}
							/>
						{/snippet}
						{#snippet labels()}
							{#if progress.kind === 'map'}
								<hx-div class="tickets">
									{#if progress.segments.length}
										<hx-span
											class="segments"
											data-field="map-progress"
											role="img"
											aria-label={progress.text}
										>
											{#each progress.segments as state, i (i)}<hx-span data-segment={state}
												></hx-span>{/each}
										</hx-span>
									{/if}
									<hx-span>{progress.text}</hx-span></hx-div
								>
							{:else if card.plan.total > 0}
								<Meter
									label="Progress"
									value={(100 * card.plan.done) / card.plan.total}
									display={progress.text}
								/>
							{/if}
							{#if extra}<hx-span class="secondary">{extra}</hx-span>{/if}
						{/snippet}
					</parts.Item>
				</hx-div>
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
		.plan :global(.item-card) {
			padding: var(--hx-space-14);
		}
	}
	.plan :global(.item-card-title) {
		min-height: 0;
	}
	.plan :global(.meter) {
		display: grid;
		grid-template-columns: minmax(0, 1fr) auto;
		align-items: center;
		gap: var(--hx-space-8);
		color: var(--oh-muted);
		font-size: var(--hx-type-size-compact);
	}
	.plan :global(.meter-head) {
		grid-column: 2;
		grid-row: 1;
	}
	.plan :global(.meter-head span) {
		display: none;
	}
	.plan :global(.meter-head strong) {
		font-weight: 400;
	}
	.plan :global(.meter-track) {
		grid-column: 1;
		grid-row: 1;
	}
	.plan :global(.meter-fill) {
		background: var(--hx-color-primary);
	}

	.plan {
		position: relative;
		isolation: isolate;
	}
	.plan :global(.item-card) {
		background: var(--hx-color-surface-raised);
		padding: var(--hx-space-16);
	}
	.plan :global(.item-card-title) {
		text-align: left;
		font-size: var(--hx-type-size-base);
		line-height: var(--hx-style-leading-snug);
	}
	.plan :global(.item-card-title)::after {
		position: absolute;
		inset: 0;
		content: '';
	}
	.plan :global(.meter),
	.tickets {
		width: 100%;
	}
	.tickets,
	.secondary {
		color: var(--oh-muted);
		font-size: var(--hx-type-size-compact);
	}
	.tickets,
	.segments {
		display: flex;
		align-items: center;
		gap: var(--hx-space-8);
	}
	.segments {
		gap: var(--hx-space-2);
		flex: 1;
		min-width: 0;
	}
	.segments span {
		flex: 1;
		height: var(--hx-space-8);
		border-radius: var(--hx-radius-pill);
		background: var(--oh-line);
	}
	.segments [data-segment='done'] {
		background: var(--oh-ok);
	}
	.segments [data-segment='working'] {
		background: var(--oh-info);
	}
	.segments [data-segment='you'],
	.segments [data-segment='blocked'] {
		background: var(--oh-warn);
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
