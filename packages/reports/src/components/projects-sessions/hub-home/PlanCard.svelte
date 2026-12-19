<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import type { planCard } from '$reports/lib/projects-sessions/hub-home/PlansFactory';
	let { card, open }: { card: ReturnType<typeof planCard>; open: (id: string) => void } = $props();
	const plan = $derived(card.plan);
</script>

<hx-button
	type="button"
	class="oh-group"
	data-harness-component="plan-card"
	onclick={() => open(plan.id)}
>
	<hx-span class="tags">
		{#if plan.project}<hx-span>{plan.project}</hx-span>{/if}
		<hx-span data-status={card.status}
			>{[card.model, card.status].filter(Boolean).join(' · ')}</hx-span
		>
	</hx-span>
	<hx-strong>{plan.title}</hx-strong>
	{#if plan.total > 0}
		<hx-span class="meter"
			><hx-span class="track"
				><hx-span class="fill" style:width={Math.min(100, (100 * plan.done) / plan.total) + '%'}
				></hx-span></hx-span
			>{plan.done} of {plan.total}
			{plan.total === 1 ? 'step' : 'steps'}</hx-span
		>
	{/if}
	{#if card.images}<hx-span class="sub"
			>{card.images} {card.images === 1 ? 'screenshot' : 'screenshots'}</hx-span
		>{/if}
</hx-button>

<style>
	button {
		text-align: left;
		display: grid;
		gap: 12px;
		width: 100%;
		min-width: 0;
		color: inherit;
		font: inherit;
		cursor: pointer;
		overflow-wrap: anywhere;
	}
	.tags,
	.meter {
		display: flex;
		gap: 6px;
		align-items: center;
		font-size: 13px;
	}
	.tags {
		flex-wrap: wrap;
		font-weight: 600;
	}
	.tags span {
		background: var(--oh-line);
		padding: 4px 9px;
		border-radius: 24px;
	}
	.tags [data-status='needs you'] {
		color: var(--oh-warn);
		background: color-mix(in srgb, var(--oh-warn) 14%, transparent);
	}
	.tags [data-status='running'] {
		color: var(--oh-info);
		background: color-mix(in srgb, var(--oh-info) 14%, transparent);
	}
	.meter {
		color: var(--oh-muted);
	}
	.track,
	.fill {
		display: block;
		height: 6px;
		border-radius: 8px;
		background: var(--oh-line);
	}
	.track {
		flex: 1;
	}
	.fill {
		background: #f3c33b;
	}
</style>
