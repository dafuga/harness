<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<!-- @harness-uid u_t34n3k25uz -->
<script lang="ts">
	import StatusLabel from './StatusLabel.svelte';
	import { formatModelName } from '$reports/lib/projects-sessions/hub-home/modelDisplayName';
	import { formatProjectName } from '$reports/lib/projects-sessions/hub-home/projectDisplayName';
	import type { planCard } from '$reports/lib/projects-sessions/hub-home/plansView';
	let { card, open }: { card: ReturnType<typeof planCard>; open: (id: string) => void } = $props();
	const plan = $derived(card.plan);
	const project = $derived(formatProjectName(plan.project));
	const label = $derived([formatModelName(card.model), card.status].filter(Boolean).join(' · '));
	const progress = $derived(card.progress);
	const secondary = $derived(
		[
			card.map ? 'Wayfinder map' : null,
			card.images ? `${card.images} ${card.images === 1 ? 'screenshot' : 'screenshots'}` : null,
			card.prototypeReady ? 'prototype ready' : null,
			card.comments ? `${card.comments} ${card.comments === 1 ? 'comment' : 'comments'}` : null
		]
			.filter(Boolean)
			.join(' · ')
	);
</script>

<hx-button
	type="button"
	class="oh-group"
	data-harness-component="plan-card"
	data-part="PlanCard"
	onclick={() => open(plan.id)}
>
	<hx-span class="heading">
		{#if project}<hx-span class="metadata" data-field="project">{project}</hx-span>{/if}
		<StatusLabel state={card.status} {label} />
		{#if card.reviewCount}
			<hx-span class="review" data-field="reviews">
				<StatusLabel
					state="in-review"
					label={`${card.reviewCount} ${card.reviewCount === 1 ? 'build' : 'builds'} to review`}
				/>
				<hx-svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8">
					<hx-svg-path d="M2.5 12s3.5-6 9.5-6 9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6Z" />
					<hx-svg-circle cx="12" cy="12" r="2.8" />
				</hx-svg>
			</hx-span>
		{/if}
	</hx-span>
	<hx-strong class="title">{plan.title}</hx-strong>
	{#if progress.kind === 'map'}
		<hx-span class="meter">
			{#if !progress.draft && progress.segments.length}
				<hx-span
					class="mbar"
					data-field="map-progress"
					role="img"
					aria-label={`${progress.done} of ${progress.total} tickets done`}
				>
					{#each progress.segments as state, index (index)}
						<hx-span class="segment" data-segment={state}></hx-span>
					{/each}
				</hx-span>
			{/if}
			<hx-span class="meter-text">{progress.text}</hx-span>
		</hx-span>
	{:else if plan.total > 0}
		<hx-span class="meter">
			<hx-span class="track" aria-hidden="true">
				<hx-span
					data-field="step-progress"
					style:width={Math.min(100, (100 * plan.done) / plan.total) + '%'}
				></hx-span>
			</hx-span>
			<hx-span class="meter-text">{progress.text}</hx-span>
		</hx-span>
	{/if}
	{#if secondary}
		<hx-span class="secondary">{secondary}</hx-span>
	{/if}
</hx-button>

<style>
	button.oh-group {
		text-align: left;
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--hx-space-10);
		padding: var(--hx-space-16);
		width: 100%;
		min-width: 0;
		background: var(--hx-color-surface-raised);
		color: inherit;
		font: inherit;
		cursor: pointer;
		overflow-wrap: anywhere;
	}
	button.oh-group:hover {
		border-color: var(--oh-muted);
	}
	button.oh-group .title {
		font-size: var(--hx-type-size-base);
		font-weight: var(--hx-style-weight-bold);
		line-height: var(--hx-style-leading-snug);
		min-width: 0;
	}
	.heading,
	.meter {
		display: flex;
		align-items: center;
	}
	.heading {
		gap: var(--hx-space-8);
		flex-wrap: wrap;
	}
	.meter {
		gap: var(--hx-space-10);
	}
	.review {
		display: inline-flex;
		align-items: center;
		position: relative;
		color: var(--hx-color-warning);
	}
	.review :global(.pill) {
		padding-inline-start: var(--hx-space-26);
	}
	.review svg {
		position: absolute;
		inset-inline-start: var(--hx-space-9);
		width: var(--hx-space-14);
		height: var(--hx-space-14);
	}
	.metadata {
		padding: var(--hx-space-2) var(--hx-space-10);
		border-radius: var(--hx-radius-pill);
		background: var(--raised, var(--oh-line, var(--hx-color-border)));
		font-size: var(--hx-type-size-xs);
		font-weight: var(--hx-style-weight-semibold);
		line-height: var(--hx-style-leading-normal);
		min-width: 0;
	}
	.secondary,
	.meter {
		font-size: var(--hx-type-size-compact);
		line-height: var(--hx-style-leading-snug);
		color: var(--oh-muted, var(--hx-color-text-muted));
	}
	.track + .meter-text,
	.mbar + .meter-text {
		flex: none;
		white-space: nowrap;
		font-variant-numeric: var(--hx-style-numeric-tabular);
	}
	.track {
		flex: 1;
		min-width: 0;
		height: var(--hx-space-7);
		border-radius: var(--hx-radius-pill);
		background: var(--raised, var(--oh-line, var(--hx-color-border)));
		overflow: hidden;
	}
	.track span {
		display: block;
		height: 100%;
		border-radius: inherit;
		background: var(--hx-color-primary);
	}
	.mbar {
		flex: 1;
		display: flex;
		gap: var(--hx-space-3);
		min-width: 0;
	}
	.segment {
		flex: 1;
		min-width: 0;
		height: var(--hx-space-8);
		border-radius: var(--hx-radius-pill);
		background: var(--oh-line, var(--hx-color-border));
	}
	.segment[data-segment='done'] {
		background: var(--oh-ok, var(--hx-color-success));
	}
	.segment[data-segment='working'] {
		background: var(--oh-info, var(--hx-color-info));
	}
	.segment[data-segment='you'] {
		background: var(--oh-warn, var(--hx-color-warning));
	}
	.segment[data-segment='blocked'] {
		background: var(--oh-warn, var(--hx-color-warning));
	}
	@media (max-width: 760px) {
		button.oh-group {
			padding: var(--hx-space-14);
		}
	}
</style>
