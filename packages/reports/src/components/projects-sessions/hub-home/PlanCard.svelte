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
</script>

<hx-button
	type="button"
	class="oh-group"
	data-harness-component="plan-card"
	onclick={() => open(plan.id)}
>
	<hx-span class="heading">
		{#if project}<hx-span class="metadata" data-field="project">{project}</hx-span>{/if}
		<StatusLabel state={card.status} {label} />
	</hx-span>
	<hx-strong>{plan.title}</hx-strong>
	{#if plan.total > 0}
		<hx-span class="meter">
			<hx-span class="track" aria-hidden="true">
				<hx-span
					data-field="step-progress"
					style:width={Math.min(100, (100 * plan.done) / plan.total) + '%'}
				></hx-span>
			</hx-span>
			{plan.done} of {plan.total}
			{plan.total === 1 ? 'step' : 'steps'}
		</hx-span>
	{/if}
	{#if next || card.images}
		<hx-span class="secondary">
			{[
				next?.title,
				card.images ? `${card.images} ${card.images === 1 ? 'screenshot' : 'screenshots'}` : null
			]
				.filter(Boolean)
				.join(' · ')}
		</hx-span>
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
		padding: 2px 9px;
		border-radius: var(--hx-radius-pill);
		background: var(--raised, var(--oh-line));
		font-size: 12px;
		font-weight: 600;
		line-height: 1.5;
		min-width: 0;
	}
	.secondary,
	.meter {
		font-size: var(--hx-type-size-sm);
		color: var(--oh-muted);
	}
	.track {
		flex: 1;
		height: var(--hx-space-6);
		border-radius: var(--hx-radius-pill);
		background: var(--raised, var(--oh-line));
		overflow: hidden;
	}
	.track span {
		display: block;
		height: 100%;
		border-radius: inherit;
		background: var(--hx-color-primary);
	}
</style>
