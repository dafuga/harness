<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_5suu4gt7uy -->
<script module lang="ts">
	export const example = {
		title: 'Flow',
		steps: ['Session', 'Queue', 'Sender', 'Phone']
	};
</script>

<script lang="ts">
	import FlowStepChip from '../shared-primitives/FlowStepChip.svelte';

	let { title, steps }: { title: string; steps: string[] } = $props();
</script>

<hx-section class="flow-section" data-harness-component="hub-view-spec-dialog-flow">
	<hx-h4 class="flow-title">{title}</hx-h4>
	<hx-div class="flow-steps">
	{#each steps as step, index (index)}
			{#if index > 0}
				<hx-svg class="flow-arrow" width="20" height="12" viewBox="0 0 20 12" aria-hidden="true">
					<hx-svg-path
						d="M0 6H17M12 1L18 6L12 11"
						fill="none"
						stroke="var(--hx-color-text-muted)"
						stroke-width="1.5"
					/>
				</hx-svg>
			{/if}
			<FlowStepChip label={step} />
		{/each}
	</hx-div>
</hx-section>

<style>
	.flow-section {
		display: block;
		margin: 0;
		padding: 0;
	}

	.flow-title {
		margin: 0 0 var(--hx-space-8);
		font-size: var(--hx-type-size-sm);
		font-weight: var(--hx-style-weight-semibold);
		line-height: var(--hx-style-leading-body-small);
		color: var(--hx-color-text-dialog);
		white-space: nowrap;
	}

	.flow-steps {
		display: flex;
		flex-wrap: nowrap;
		align-items: center;
		gap: var(--hx-space-8);
	}

	.flow-arrow {
		display: block;
		flex: none;
		width: 20px;
		height: 12px;
	}

	@media (max-width: 600px) {
		.flow-title {
			font-size: var(--hx-type-size-base);
		}

		.flow-steps {
			gap: var(--hx-space-4);
		}

		.flow-arrow {
			width: 16px;
			height: 9.6px;
		}

		.flow-steps :global(.flow-step-chip.flow-step-chip) {
			flex: 1 1 0;
			width: auto;
			min-width: 0;
			padding-left: var(--hx-space-2);
			padding-right: var(--hx-space-2);
		}
	}
</style>
