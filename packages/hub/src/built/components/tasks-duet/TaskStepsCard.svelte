<script module lang="ts">
	export const example = {
		steps: [
			{ id: 's1', label: 'Checked test suite', status: 'done' as const },
			{
				id: 's2',
				label: 'Build preview bundle',
				status: 'current' as const,
				detail: 'Compiling routes'
			},
			{ id: 's3', label: 'Capture screenshots', status: 'pending' as const }
		]
	};
</script>

<script lang="ts">
	import type { DuetTaskStep } from './duetTasks.types';

	let { steps }: { steps: DuetTaskStep[] } = $props();

	let showEarlier = $state(false);
	let doneSteps = $derived(steps.filter((s) => s.status === 'done'));
	let activeSteps = $derived(steps.filter((s) => s.status !== 'done'));
	let earlierLabel = $derived(
		`${showEarlier ? 'Hide' : 'Show'} ${doneSteps.length} completed ${doneSteps.length === 1 ? 'step' : 'steps'}`
	);
</script>

{#if steps.length > 0}
	<section class="duet-steps-card" aria-label="Task steps">
		{#if doneSteps.length > 0}
			<button
				type="button"
				class="duet-earlier-btn"
				aria-expanded={showEarlier}
				onclick={() => (showEarlier = !showEarlier)}
			>
				{earlierLabel}
			</button>
		{/if}
		<ol class="duet-steps-list">
			{#if showEarlier}
				{#each doneSteps as step (step.id)}
					<li class="duet-step" data-status="done">
						<span class="duet-step-dot" aria-hidden="true">✓</span>
						<span class="duet-step-label">{step.label}</span>
					</li>
				{/each}
			{/if}
			{#each activeSteps as step (step.id)}
				<li class="duet-step" data-status={step.status}>
					<span class="duet-step-dot" aria-hidden="true">
						{step.status === 'current' ? '●' : '○'}
					</span>
					<div class="duet-step-copy">
						<span class="duet-step-label">{step.label}</span>
						{#if step.detail}
							<p class="duet-step-detail">{step.detail}</p>
						{/if}
					</div>
				</li>
			{/each}
		</ol>
	</section>
{/if}

<style>
	.duet-steps-card {
		display: grid;
		gap: var(--hx-space-12);
		padding: var(--hx-space-18) var(--hx-space-16) var(--hx-space-16);
		border-radius: var(--hx-radius-xlarge);
		background: var(--hx-color-surface);
	}

	.duet-earlier-btn {
		justify-self: start;
		min-height: var(--hx-space-44);
		padding: 0;
		border: 0;
		background: transparent;
		color: var(--hx-color-text-muted);
		font-size: var(--hx-type-size-sm);
		font-weight: var(--hx-style-weight-medium);
		cursor: pointer;
	}

	.duet-steps-list {
		list-style: none;
		margin: 0;
		padding: 0;
		display: grid;
		gap: var(--hx-space-14);
	}

	.duet-step {
		display: grid;
		grid-template-columns: var(--hx-space-24) minmax(0, 1fr);
		gap: var(--hx-space-12);
		align-items: start;
		font-size: var(--hx-type-size-md);
		color: var(--hx-color-text-muted);
	}

	.duet-step[data-status='current'] {
		color: var(--hx-color-text);
		font-weight: var(--hx-style-weight-semibold);
	}

	.duet-step-dot {
		display: grid;
		place-items: center;
		width: var(--hx-space-24);
		height: var(--hx-space-24);
		font-size: var(--hx-type-size-xs);
		color: var(--hx-color-text-muted);
	}

	.duet-step[data-status='done'] .duet-step-dot {
		color: var(--hx-color-success);
	}

	.duet-step[data-status='current'] .duet-step-dot {
		color: var(--hx-color-info);
	}

	.duet-step-copy {
		display: grid;
		gap: var(--hx-space-4);
		min-width: 0;
	}

	.duet-step-detail {
		margin: 0;
		font-size: var(--hx-type-size-sm);
		font-weight: var(--hx-style-weight-regular);
		color: var(--hx-color-text-supporting);
	}
</style>
