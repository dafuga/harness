<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import StatusLabel from './StatusLabel.svelte';
	import type { planCard } from '$reports/lib/projects-sessions/hub-home/PlansFactory';
	let { card, open }: { card: ReturnType<typeof planCard>; open: (id: string) => void } = $props();
	const plan = $derived(card.plan);
	const metadata = $derived([plan.project?.trim(), card.model?.trim()].filter(Boolean).join(' · '));
	// Group long plans so segments still fit on a phone. Keep exact counts alongside.
	const segments = $derived(Math.min(plan.total, 32));
	const next = $derived(plan.steps.find((step) => !step.done));
</script>

<hx-button
	type="button"
	class="oh-group"
	data-harness-component="plan-card"
	onclick={() => open(plan.id)}
>
	<hx-span class="heading">
		{#if metadata}<hx-span class="metadata">{metadata}</hx-span>{/if}
		<StatusLabel state={card.status} />
	</hx-span>
	<hx-strong>{plan.title}</hx-strong>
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
	{#if plan.total > 0}
		<hx-span class="meter">
			<hx-span class="track" aria-hidden="true">
				{#each { length: segments } as _, i}
					<hx-span data-complete={(i + 1) * plan.total <= plan.done * segments}></hx-span>
				{/each}
			</hx-span>
			{plan.done} of {plan.total}
			{plan.total === 1 ? 'step' : 'steps'}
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
		justify-content: flex-end;
	}
	.metadata {
		flex: 1;
		min-width: 0;
	}
	.metadata,
	.secondary,
	.meter {
		font-size: var(--hx-type-size-sm);
		color: var(--oh-muted);
	}
	.track {
		display: flex;
		gap: var(--hx-space-3);
		flex: 1;
	}
	.track span {
		flex: 1;
		height: var(--hx-space-6);
		border-radius: var(--hx-radius-pill);
		background: var(--oh-line);
	}
	.track [data-complete='true'] {
		background: var(--hx-color-primary);
	}
</style>
