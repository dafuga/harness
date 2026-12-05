<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_ekvkrurw3w -->
<script module lang="ts">
	export const example = { rows: ['[step title]'] };
</script>

<script lang="ts">
	import type { StepRowEntry, StepRowItem, StepRowProps } from './StepRow.types';

	let { rows }: StepRowProps = $props();

	function toEntry(row: StepRowItem): StepRowEntry {
		return typeof row === 'string' ? { title: row, done: true } : row;
	}
</script>

<hx-ul class="step-list" data-harness-component="step-row">
	{#each rows.map(toEntry) as step, index (index)}
		<hx-li class="step-row">
			<hx-svg
				class="step-icon"
				class:step-icon-open={!step.done}
				width="18"
				height="18"
				viewBox="0 0 18 18"
				fill="none"
				stroke="currentColor"
				stroke-width="1.8"
				stroke-linecap="round"
				stroke-linejoin="round"
				aria-hidden="true"
			>
				<hx-svg-circle cx="9" cy="9" r="7.5" />
				{#if step.done}
					<hx-svg-path d="M5.5 9.2l2.4 2.4 4.6-5" />
				{/if}
			</hx-svg>
			<hx-span class="step-title">{step.title}</hx-span>
		</hx-li>
	{/each}
</hx-ul>

<style>
	.step-list {
		display: grid;
		gap: var(--hx-space-4);
		list-style: none;
		margin: 0;
		padding: 0;
	}

	.step-row {
		display: flex;
		align-items: center;
		gap: var(--hx-space-12);
		box-sizing: border-box;
		margin: 0;
		padding: var(--hx-space-12) var(--hx-space-14);
		border: 1px solid var(--hx-color-surface-card-line);
		border-radius: var(--hx-radius-small);
		background: var(--hx-color-surface-card);
	}

	.step-icon {
		flex: 0 0 18px;
		width: 18px;
		height: 18px;
		color: var(--hx-color-success-ink);
	}

	.step-icon-open {
		color: var(--hx-color-text-muted);
	}

	.step-title {
		font-size: var(--hx-type-size-sm);
		font-weight: 400;
		color: var(--hx-color-text-dialog);
		white-space: nowrap;
	}
</style>
