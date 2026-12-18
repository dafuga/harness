<script module lang="ts">
	export const example = {
		state: 'working' as const,
		label: 'Working'
	};
</script>

<script lang="ts">
	import type { DuetTaskState } from './duetTasks.types';

	let { state, label = '' }: { state: DuetTaskState; label?: string } = $props();
</script>

<span class="duet-status-icon" data-state={state} aria-label={label || state} role="img">
	{#if state === 'working'}
		<svg viewBox="0 0 24 24" aria-hidden="true">
			<circle cx="12" cy="12" r="8" stroke-dasharray="32 18" />
			<circle cx="12" cy="12" r="3" />
		</svg>
	{:else if state === 'needs-input'}
		<svg viewBox="0 0 24 24" aria-hidden="true">
			<circle cx="12" cy="12" r="9" />
			<path d="M12 8v5M12 16.5h.01" />
		</svg>
	{:else if state === 'ready' || state === 'done'}
		<svg viewBox="0 0 24 24" aria-hidden="true">
			<circle cx="12" cy="12" r="9" />
			<path d="M8.5 12.5l2.5 2.5 4.8-5.2" />
		</svg>
	{:else if state === 'scheduled'}
		<svg viewBox="0 0 24 24" aria-hidden="true">
			<circle cx="12" cy="12" r="9" />
			<path d="M12 7v5l3 2" />
		</svg>
	{:else}
		<svg viewBox="0 0 24 24" aria-hidden="true">
			<circle cx="12" cy="12" r="9" stroke-dasharray="4 4" />
		</svg>
	{/if}
</span>

<style>
	.duet-status-icon {
		display: inline-grid;
		place-items: center;
		width: var(--hx-space-24);
		height: var(--hx-space-24);
		color: var(--hx-color-text-muted);
		flex: none;
	}

	.duet-status-icon[data-state='working'] {
		color: var(--hx-color-info);
	}

	.duet-status-icon[data-state='needs-input'] {
		color: var(--hx-color-warning);
	}

	.duet-status-icon[data-state='ready'],
	.duet-status-icon[data-state='done'] {
		color: var(--hx-color-success);
	}

	.duet-status-icon svg {
		width: var(--hx-space-24);
		height: var(--hx-space-24);
		fill: none;
		stroke: currentColor;
		stroke-width: var(--hx-border-thick);
		stroke-linecap: round;
		stroke-linejoin: round;
		display: block;
	}
</style>
