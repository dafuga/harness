<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import HarnessIcon from '../../explorer-ui/HarnessIcon.svelte';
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
		label = 'Steps'
	}: { steps: readonly Step[]; foldDone?: boolean; compact?: boolean; label?: string } = $props();
	let expanded = $state(false);
	const done = $derived(steps.filter((step) => step.status === 'done').length);
	const visible = $derived(
		foldDone && !expanded ? steps.filter((step) => step.status !== 'done') : steps
	);
</script>

{#if steps.length}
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
		gap: 10px;
		padding: 14px;
		border: 1px solid var(--line, var(--oh-line, #31312e));
		border-radius: 16px;
		background: var(--hx-color-surface);
		color: var(--hx-color-text);
		overflow-wrap: anywhere;
	}
	h3,
	.steps ol {
		margin: 0;
		padding: 0;
	}
	h3 {
		font-size: 14.5px;
	}
	.steps ol {
		list-style: none;
		display: grid;
		gap: 10px;
	}
	.steps li {
		display: flex;
		align-items: flex-start;
		gap: 12px;
		color: var(--hx-color-text-muted);
		font: 400 14px/1.5 system-ui;
	}
	.steps li[data-status='current'] {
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
