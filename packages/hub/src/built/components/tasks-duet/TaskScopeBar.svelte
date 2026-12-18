<script module lang="ts">
	export const example = {
		scope: 'all' as const
	};
</script>

<script lang="ts">
	import type { DuetTaskScope } from './duetTasks.types';

	let {
		scope = 'all',
		onChange
	}: {
		scope?: DuetTaskScope;
		onChange?: (scope: DuetTaskScope) => void;
	} = $props();

	const choices: ReadonlyArray<readonly [DuetTaskScope, string]> = [
		['work', 'Work'],
		['personal', 'Personal'],
		['all', 'Both']
	];
</script>

<div class="duet-scope-bar" role="group" aria-label="Task scope">
	{#each choices as [val, label] (val)}
		<button
			type="button"
			class="duet-scope-btn"
			aria-pressed={scope === val}
			onclick={() => onChange?.(val)}
		>
			{label}
		</button>
	{/each}
</div>

<style>
	.duet-scope-bar {
		display: grid;
		grid-auto-flow: column;
		grid-auto-columns: 1fr;
		padding: var(--hx-space-4);
		border-radius: var(--hx-radius-pill);
		background: var(--hx-color-surface);
	}

	.duet-scope-btn {
		min-height: var(--hx-space-36);
		border: 0;
		border-radius: var(--hx-radius-pill);
		background: transparent;
		color: var(--hx-color-text-muted);
		font-size: var(--hx-type-size-sm);
		font-weight: var(--hx-style-weight-medium);
		cursor: pointer;
	}

	.duet-scope-btn[aria-pressed='true'] {
		background: var(--hx-color-surface-raised);
		color: var(--hx-color-text);
	}
</style>
