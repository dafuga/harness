<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import HarnessIcon from '../../explorer-ui/HarnessIcon.svelte';
	import StateBox from './StateBox.svelte';
	import type { ListNotice } from './listRow.types';
	type Step = {
		id: string;
		label: string;
		status: 'done' | 'current' | 'pending';
		detail?: string;
		spinning?: boolean;
	};
	let {
		steps,
		foldDone = false,
		compact = false,
		label = 'Steps',
		notice
	}: {
		steps: readonly Step[];
		foldDone?: boolean;
		compact?: boolean;
		label?: string;
		/** Loading or failed. A full list with no steps says so. */
		notice?: ListNotice;
	} = $props();
	let expanded = $state(false);
	const done = $derived(steps.filter((step) => step.status === 'done').length);
	const visible = $derived(
		foldDone && !expanded ? steps.filter((step) => step.status !== 'done') : steps
	);
</script>

{#if notice || (!steps.length && !compact)}
	<hx-section class="steps" data-harness-component="step-list" data-part="StepList">
		<StateBox {notice} empty="No steps yet" />
	</hx-section>
{:else if steps.length}
	<hx-section
		class:steps={!compact}
		aria-label={label}
		data-harness-component="step-list"
		data-part="StepList"
	>
		{#if !compact}
			<hx-h3 aria-label={done + ' of ' + steps.length + ' complete'}
				>{done} of {steps.length} steps done</hx-h3
			>
			{#if foldDone && done}
				<hx-button type="button" aria-expanded={expanded} onclick={() => (expanded = !expanded)}>
					{[expanded ? 'Hide' : 'Show', done, 'completed', done === 1 ? 'step' : 'steps'].join(' ')}
				</hx-button>
			{/if}
		{/if}
		<hx-ol class:cvs={compact} data-field="steps">
			{#each visible as step (step.id)}
				<hx-li
					class:d={compact && step.status === 'done'}
					class:now={compact && step.status === 'current'}
					class:sp={compact && step.status === 'current' && !!step.spinning}
					data-status={step.status}
					data-done={step.status === 'done' ? 'true' : 'false'}
					aria-current={step.status === 'current' ? 'step' : undefined}
				>
					{#if compact}
						{#if step.status === 'done'}
							<HarnessIcon name="check" size={18} />
						{:else}
							<hx-span
								class="cv-ring"
								class:cv-spin={step.status === 'current' && !!step.spinning}
								aria-hidden="true"
							></hx-span>
						{/if}
					{:else}
						<hx-span class="mark" aria-hidden="true"
							>{#if step.status === 'done'}<HarnessIcon name="check" size={11} />{/if}</hx-span
						>
					{/if}
					<hx-span
						>{step.label}{#if step.detail}<hx-small>{step.detail}</hx-small>{/if}</hx-span
					>
				</hx-li>
			{/each}
		</hx-ol>
	</hx-section>
{/if}

<style>
	.steps {
		display: grid;
		gap: var(--hx-space-10);
		padding: var(--hx-space-14);
		border: var(--hx-border-thin) solid var(--hx-color-border);
		border-radius: var(--hx-radius-xlarge);
		background: var(--hx-color-surface-raised);
		color: var(--hx-color-text);
		overflow-wrap: anywhere;
	}
	h3,
	.steps ol {
		margin: 0;
		padding: 0;
	}
	h3 {
		font-size: var(--hx-type-size-sm);
	}
	@media (max-width: 760px) {
		h3 {
			margin-block: var(--hx-space-1);
		}
	}
	.steps ol {
		list-style: none;
		display: grid;
		gap: var(--hx-space-10);
	}
	.steps li {
		display: flex;
		align-items: flex-start;
		gap: var(--hx-space-12);
		color: var(--hx-color-text-muted);
		font: var(--hx-style-body-small);
	}
	.steps li[data-status='current'] {
		color: inherit;
		font-weight: var(--hx-style-weight-semibold);
	}
	.mark {
		display: grid;
		place-items: center;
		box-sizing: border-box;
		width: 14px;
		height: 14px;
		margin-top: var(--hx-space-3);
		border: var(--hx-border-thin) solid currentColor;
		border-radius: var(--hx-radius-round);
		flex: none;
	}
	[data-status='done'] .mark {
		color: var(--hx-color-success);
	}
	[data-status='current'] .mark {
		color: var(--hx-color-info);
		border-left-color: transparent;
	}
	small {
		display: block;
		font-size: var(--hx-type-size-compact);
		font-weight: var(--hx-style-weight-regular);
	}
	button {
		background: none;
		border: 0;
		color: inherit;
		cursor: pointer;
		text-align: left;
		min-height: 44px;
	}
</style>
