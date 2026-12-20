<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import StatusLabel from './StatusLabel.svelte';
	import type { planCard } from '$reports/lib/projects-sessions/hub-home/PlansFactory';
	let { card, open }: { card: ReturnType<typeof planCard>; open: (id: string) => void } = $props();
	const plan = $derived(card.plan);
	const project = $derived(plan.project?.trim());
	const label = $derived([card.model?.trim(), card.status].filter(Boolean).join(' · '));
	const next = $derived(plan.steps.find((step) => !step.done));
	const progress = $derived(card.progress);
	const secondary = $derived(
		[
			card.map ? 'Wayfinder map' : null,
			next?.title,
			card.images ? `${card.images} ${card.images === 1 ? 'screenshot' : 'screenshots'}` : null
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
	</hx-span>
	<hx-strong>{plan.title}</hx-strong>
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
			{progress.text}
		</hx-span>
	{:else if plan.total > 0}
		<hx-span class="meter">
			<hx-span class="track" aria-hidden="true">
				<hx-span
					data-field="step-progress"
					style:width={Math.min(100, (100 * plan.done) / plan.total) + '%'}
				></hx-span>
			</hx-span>
			{progress.text}
		</hx-span>
	{/if}
	{#if secondary}
		<hx-span class="secondary">{secondary}</hx-span>
	{/if}
</hx-button>

<style>
	button {
		text-align: left;
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--hx-space-8);
		width: 100%;
		min-width: 0;
		color: inherit;
		font: inherit;
		cursor: pointer;
		overflow-wrap: anywhere;
	}
	button:hover {
		border-color: var(--oh-muted);
	}
	.heading,
	.meter {
		display: flex;
		gap: var(--hx-space-8);
		align-items: center;
	}
	.heading {
		flex-wrap: wrap;
	}
	.metadata {
		padding: var(--hx-space-2) var(--hx-space-10);
		border-radius: var(--hx-radius-pill);
		background: var(--raised, var(--oh-line, var(--hx-color-border)));
		font-size: var(--hx-type-size-xs);
		font-weight: var(--hx-style-weight-semibold);
		line-height: 1.5;
		min-width: 0;
	}
	.secondary,
	.meter {
		font-size: var(--hx-type-size-sm);
		color: var(--oh-muted, var(--hx-color-text-muted));
	}
	.track {
		flex: 1;
		height: var(--hx-space-6);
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
		height: var(--hx-space-6);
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
		background: var(--hx-color-primary);
	}
	.segment[data-segment='blocked'] {
		background: var(--oh-warn, var(--hx-color-warning));
	}
</style>
