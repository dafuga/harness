<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import HarnessIcon from '../../explorer-ui/HarnessIcon.svelte';
	type Step = {
		id: string;
		label: string;
		status: 'done' | 'current' | 'pending';
		detail?: string;
	};
	let {
		steps,
		foldDone = false,
		label = 'Steps'
	}: { steps: readonly Step[]; foldDone?: boolean; label?: string } = $props();
	let expanded = $state(false);
	const done = $derived(steps.filter((step) => step.status === 'done').length);
	const visible = $derived(
		foldDone && !expanded ? steps.filter((step) => step.status !== 'done') : steps
	);
</script>

{#if steps.length}
	<hx-section
		class="steps"
		aria-label={label}
		data-harness-component="step-list"
		data-part="StepList"
	>
		<hx-h3 aria-label={done + ' of ' + steps.length + ' complete'}
			>{done} of {steps.length} steps done</hx-h3
		>
		{#if foldDone && done}
			<hx-button type="button" aria-expanded={expanded} onclick={() => (expanded = !expanded)}>
				{[expanded ? 'Hide' : 'Show', done, 'completed', done === 1 ? 'step' : 'steps'].join(' ')}
			</hx-button>
		{/if}
		<hx-ol data-field="steps">
			{#each visible as step (step.id)}
				<hx-li
					data-status={step.status}
					data-done={step.status === 'done' ? 'true' : 'false'}
					aria-current={step.status === 'current' ? 'step' : undefined}
				>
					<hx-span class="mark" aria-hidden="true"
						>{#if step.status === 'done'}<HarnessIcon name="check" size={11} />{/if}</hx-span
					>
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
		gap: 10px;
		padding: 14px;
		border: 1px solid var(--line, var(--oh-line, #31312e));
		border-radius: 16px;
		background: var(--surface, var(--hx-color-surface));
		color: var(--ink, var(--hx-color-text));
		overflow-wrap: anywhere;
	}
	h3,
	ol {
		margin: 0;
		padding: 0;
	}
	h3 {
		font-size: 14.5px;
	}
	ol {
		list-style: none;
		display: grid;
		gap: 10px;
	}
	li {
		display: flex;
		align-items: flex-start;
		gap: 12px;
		color: var(--ink3, var(--hx-color-text-muted));
		font: 400 14px/1.5 system-ui;
	}
	li[data-status='current'] {
		color: inherit;
		font-weight: 650;
	}
	.mark {
		display: grid;
		place-items: center;
		box-sizing: border-box;
		width: 14px;
		height: 14px;
		margin-top: 3px;
		border: 1px solid currentColor;
		border-radius: 50%;
		flex: none;
	}
	[data-status='done'] .mark {
		color: var(--ok, #34d399);
	}
	[data-status='current'] .mark {
		color: var(--info, #73b7ff);
		border-left-color: transparent;
	}
	small {
		display: block;
		font-size: 13px;
		font-weight: 400;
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
