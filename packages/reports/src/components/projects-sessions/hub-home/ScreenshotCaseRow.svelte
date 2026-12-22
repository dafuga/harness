<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script module lang="ts">
	import type { ScreenshotCaseData } from './testBreakdown.types';
	/** @pure One line under a screenshot case: time, both matches and tolerance. */
	function formatCaseSummary(row: ScreenshotCaseData): string {
		if (row.result === 'run') return 'Taking the picture';
		const parts: string[] = [];
		if (row.durationMs != null) parts.push(formatDuration(row.durationMs));
		if (row.matchPercent != null)
			parts.push(`${Math.round(row.matchPercent * 10) / 10}% like the prototype`);
		if (row.referencePercent != null)
			parts.push(`${row.referencePercent}% like the build reference`);
		if (row.tolerance) parts.push(`tolerance ${row.tolerance}`);
		return parts.join(' · ');
	}
</script>

<script lang="ts">
	import TestStatusIcon from './TestStatusIcon.svelte';
	import { formatCaseResult, formatDuration } from './UnitTestRow.svelte';

	let {
		row,
		open = false,
		onToggle,
		onCompare,
		onHistory
	}: {
		/** The screenshot case to show. */
		row: ScreenshotCaseData;
		/** Whether the captures are shown. */
		open?: boolean;
		/** Called with the case id when the row is tapped. */
		onToggle?: (id: string) => void;
		/** Shows the Compare button; called with the case id. */
		onCompare?: (id: string) => void;
		/** Shows the History button; called with the case id. */
		onHistory?: (id: string) => void;
	} = $props();

	const result = $derived(formatCaseResult(row.result));
</script>

<hx-div class="tbc" data-part="ScreenshotCaseRow" data-harness-component="screenshot-case-row">
	<hx-button type="button" class="tbc-head" aria-expanded={open} onclick={() => onToggle?.(row.id)}>
		<hx-span class="tbc-icon" data-tone={result.tone}>
			<TestStatusIcon word={result.word} spinning={row.result === 'run'} />
		</hx-span>
		<hx-span class="tbc-text">
			<hx-strong>{row.name}</hx-strong>
			<hx-span class="tbc-muted tbc-summary">{formatCaseSummary(row)}</hx-span>
		</hx-span>
		<hx-svg
			class="tbc-chevron"
			viewBox="0 0 24 24"
			fill="none"
			stroke="currentColor"
			stroke-width="2"
			aria-hidden="true"><hx-svg-path d={open ? 'm5 14.5 7-7 7 7' : 'm9.5 5 7 7-7 7'} /></hx-svg
		>
	</hx-button>
	{#if open}
		<hx-div class="tbc-body">
			{#if row.result === 'run'}
				<hx-p class="tbc-muted">This case is still running.</hx-p>
			{:else}
				{#if row.captures?.length}
					<hx-div class="tbc-grid">
						{#each row.captures as capture (capture.label)}
							<hx-figure>
								<hx-img src={capture.src} alt={`${capture.label}: ${row.name}`} loading="lazy" />
								<hx-figcaption>{capture.label}</hx-figcaption>
							</hx-figure>
						{/each}
					</hx-div>
				{/if}
				{#if row.failure}<hx-p class="tbc-failure">{row.failure}</hx-p>{/if}
				<hx-p class="tbc-muted"
					>The build reference is the last approved capture of this case. {row.tolerance
						? `Approved tolerance: ${row.tolerance}.`
						: 'No tolerance approved.'}</hx-p
				>
			{/if}
			<hx-div class="tbc-actions">
				{#if onCompare}
					<hx-button type="button" class="tbc-btn" onclick={() => onCompare?.(row.id)}
						>Compare</hx-button
					>
				{/if}
				{#if onHistory}
					<hx-button type="button" class="tbc-btn" onclick={() => onHistory?.(row.id)}
						>History</hx-button
					>
				{/if}
			</hx-div>
		</hx-div>
	{/if}
</hx-div>

<style>
	.tbc {
		border-top: var(--hx-border-thin) solid var(--hx-color-border);
		container-type: inline-size;
	}
	.tbc:first-child {
		border-top: 0;
	}
	.tbc-head {
		display: flex;
		align-items: center;
		gap: var(--hx-space-12);
		width: 100%;
		min-height: var(--hx-space-44);
		padding: var(--hx-space-12) 0;
		border: 0;
		background: transparent;
		color: var(--hx-color-text);
		font: inherit;
		line-height: var(--hx-style-leading-normal);
		text-align: left;
		cursor: pointer;
	}
	.tbc-text {
		display: flex;
		flex: 1;
		flex-direction: column;
		min-width: 0;
		overflow-wrap: anywhere;
	}
	.tbc-text :global(strong) {
		font-size: calc(var(--hx-type-size-sm) + var(--hx-border-thin) / 2);
		font-weight: var(--hx-style-weight-semibold);
		line-height: calc(var(--hx-space-22) + var(--hx-border-thin) / 2);
	}
	.tbc-muted {
		color: var(--hx-color-text-muted);
		font-size: calc(var(--hx-type-size-compact) + var(--hx-border-thin) / 2);
	}
	.tbc-summary {
		line-height: calc(var(--hx-space-22) + var(--hx-border-thin));
	}
	.tbc-chevron {
		flex: none;
		width: var(--hx-space-18);
		height: var(--hx-space-18);
		margin-left: calc(var(--hx-space-2) * -1);
	}
	.tbc-failure {
		margin: 0;
		color: var(--hx-color-error);
		font-size: var(--hx-type-size-compact);
	}
	.tbc-icon {
		display: grid;
		flex: none;
		place-items: center;
		width: var(--hx-space-18);
		height: var(--hx-space-18);
	}
	.tbc-icon :global(.tsi-icon) {
		width: calc(var(--hx-space-14) + var(--hx-border-thin));
		height: calc(var(--hx-space-14) + var(--hx-border-thin));
	}
	.tbc-icon[data-tone='ok'] {
		color: var(--hx-color-success);
	}
	.tbc-icon[data-tone='error'] {
		color: var(--hx-color-error);
	}
	.tbc-icon[data-tone='info'] {
		color: var(--hx-color-info);
	}
	.tbc-body {
		display: flex;
		flex-direction: column;
		gap: var(--hx-space-10);
		padding: var(--hx-space-4) 0 var(--hx-space-14) var(--hx-space-32);
	}
	.tbc-grid {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: var(--hx-space-12);
	}
	.tbc-grid figure {
		margin: 0;
		min-width: 0;
	}
	.tbc-grid img {
		display: block;
		width: 100%;
		border: var(--hx-border-thin) solid var(--hx-color-border);
		border-radius: var(--hx-radius-control);
	}
	.tbc-grid figcaption {
		margin-top: var(--hx-space-4);
		color: var(--hx-color-text-muted);
		font-size: var(--hx-type-size-compact);
	}
	.tbc-actions {
		display: flex;
		gap: var(--hx-space-8);
	}
	.tbc-btn {
		min-height: var(--hx-space-32);
		padding: var(--hx-space-4) var(--hx-space-12);
		border: var(--hx-border-thin) solid var(--hx-color-border-strong);
		border-radius: var(--hx-radius-pill);
		background: var(--hx-color-surface);
		color: var(--hx-color-text);
		font: inherit;
		font-size: var(--hx-type-size-compact);
		cursor: pointer;
	}
	@container (max-width: 640px) {
		.tbc-body {
			padding-left: 0;
		}
	}
</style>
