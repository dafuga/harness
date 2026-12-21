<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script module lang="ts">
	import type { TestCaseResult } from './testBreakdown.types';

	/** @pure Milliseconds below one second, otherwise seconds with one decimal. */
	export function formatDuration(ms: number): string {
		return ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`;
	}

	/** @pure Result label, tone and status icon word for one test. */
	export function formatCaseResult(result: TestCaseResult): {
		readonly label: string;
		readonly tone: 'ok' | 'error' | 'info';
		readonly word: 'ok' | 'fail' | 'run';
	} {
		if (result === 'ok') return { label: 'Passed', tone: 'ok', word: 'ok' };
		if (result === 'fail') return { label: 'Failed', tone: 'error', word: 'fail' };
		return { label: 'Running', tone: 'info', word: 'run' };
	}
</script>

<script lang="ts">
	import Pill from '../../explorer-ui/explorer-kit/Pill.svelte';
	import TestStatusIcon from './TestStatusIcon.svelte';
	import type { UnitTestRowData } from './testBreakdown.types';
	import './TestStatusBadge.css';

	let {
		test,
		onHistory
	}: {
		/** The unit test to show. */
		test: UnitTestRowData;
		/** Shows the History link; called with the test id. */
		onHistory?: (id: string) => void;
	} = $props();

	const result = $derived(formatCaseResult(test.result));
</script>

<hx-div class="tbu" data-part="UnitTestRow" data-harness-component="unit-test-row">
	<hx-span class="tbu-icon" data-tone={result.tone}>
		<TestStatusIcon word={result.word} spinning={test.result === 'run'} />
	</hx-span>
	<hx-div class="tbu-text">
		<hx-strong>{test.name}</hx-strong>
		<hx-span class="tbu-muted">{test.description}</hx-span>
		{#if test.failure}<hx-span class="tbu-failure">{test.failure}</hx-span>{/if}
		<hx-span class="tbu-meta">
			<hx-span class="tst-pill-wrap" data-tone={result.tone}>
				<Pill variant="compact" tone={result.tone} state={test.result}>{result.label}</Pill>
			</hx-span>
			{#if test.result !== 'run' && test.durationMs != null}
				<hx-span class="tbu-muted">{formatDuration(test.durationMs)}</hx-span>
			{/if}
			{#if onHistory}
				<hx-button type="button" class="tbu-link" onclick={() => onHistory?.(test.id)}
					>History</hx-button
				>
			{/if}
		</hx-span>
	</hx-div>
</hx-div>

<style>
	.tbu {
		display: flex;
		gap: var(--hx-space-10);
		align-items: flex-start;
		padding: var(--hx-space-12) 0;
		border-top: var(--hx-border-thin) solid var(--hx-color-border);
		line-height: var(--hx-style-leading-normal);
	}
	.tbu-text :global(strong) {
		font-size: calc(var(--hx-type-size-sm) + var(--hx-border-thin) / 2);
		font-weight: var(--hx-style-weight-semibold);
	}
	.tbu-icon {
		margin-top: var(--hx-space-2);
	}
	.tbu:first-child {
		border-top: 0;
	}
	.tbu-text {
		display: flex;
		flex-direction: column;
		gap: var(--hx-space-4);
		min-width: 0;
		overflow-wrap: anywhere;
	}
	.tbu-meta {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--hx-space-10);
		min-height: var(--hx-space-24);
		margin-top: var(--hx-space-2);
		font-size: var(--hx-type-size-compact);
	}
	.tbu-muted {
		color: var(--hx-color-text-muted);
		font-size: calc(var(--hx-type-size-compact) + var(--hx-border-thin) / 2);
	}
	.tbu-failure {
		color: var(--hx-color-error);
		font-size: var(--hx-type-size-compact);
	}
	.tbu-icon {
		display: grid;
		flex: none;
		place-items: center;
		width: var(--hx-space-18);
		height: var(--hx-space-18);
	}
	.tbu-icon :global(.tsi-icon) {
		width: calc(var(--hx-space-14) + var(--hx-border-thin));
		height: calc(var(--hx-space-14) + var(--hx-border-thin));
	}
	.tbu-icon[data-tone='ok'] {
		color: var(--hx-color-success);
	}
	.tbu-icon[data-tone='error'] {
		color: var(--hx-color-error);
	}
	.tbu-icon[data-tone='info'] {
		color: var(--hx-color-info);
	}
	.tbu-link {
		padding: 0;
		border: 0;
		background: transparent;
		font: inherit;
		font-size: calc(var(--hx-type-size-compact) + var(--hx-border-thin) / 2);
		color: var(--hx-color-text-muted);
		cursor: pointer;
	}
</style>
