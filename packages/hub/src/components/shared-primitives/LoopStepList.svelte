<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_7szvz3qlis -->
<script module lang="ts">
	export type LoopStep = {
		label: string;
		status: string;
		tone: 'info' | 'failure' | 'complete' | 'proof';
		highlighted: boolean;
	};

	export const example: { steps: LoopStep[] } = {
		steps: [
			{ label: 'Spec: customers can check out', status: 'spec', tone: 'info', highlighted: false },
			{ label: 'Failing test recorded first', status: 'red', tone: 'failure', highlighted: false },
			{
				label: 'Repair passes the same test',
				status: 'green',
				tone: 'complete',
				highlighted: false
			},
			{ label: 'Audit, tests and screenshots', status: 'proof', tone: 'proof', highlighted: true }
		]
	};
</script>

<script lang="ts">
	import LoopStepRow from './LoopStepRow.svelte';

	let { steps }: { steps: LoopStep[] } = $props();
</script>

<hx-ul class="loop-step-list" data-harness-component="loop-step-list">
	{#each steps as step (step.label)}
		<hx-li class="step {step.tone} {step.highlighted ? 'highlighted' : ''}">
			<LoopStepRow label={step.label} status={step.status} />
		</hx-li>
	{/each}
</hx-ul>

<style>
	.loop-step-list {
		display: block;
		box-sizing: border-box;
		width: 540px;
		max-width: 100%;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.step {
		display: block;
		margin: 0;
		padding: 0;
		background: transparent;
	}

	.step.highlighted {
		background: var(--hx-color-surface-raised);
	}

	.step.highlighted :global(.loop-step-label) {
		font-weight: 600;
	}

	.step :global(.loop-step-row) {
		background: transparent;
	}

	.step :global(.status-chip) {
		min-width: 0;
		line-height: 18px;
	}

	.step.failure :global(.status-chip) {
		background: var(--hx-color-chip-need);
		color: var(--hx-color-error-ink);
	}

	.step.complete :global(.status-chip) {
		background: var(--hx-color-chip-run);
		color: var(--hx-color-success-ink);
	}

	.step.proof :global(.status-chip) {
		background: var(--hx-color-primary-tint);
		color: var(--hx-color-primary-ink);
	}
</style>
