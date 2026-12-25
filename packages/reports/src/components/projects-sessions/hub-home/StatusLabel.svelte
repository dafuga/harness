<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<!-- @harness-uid u_z444qarygv -->
<script lang="ts">
	import Pill from '../../explorer-ui/explorer-kit/Pill.svelte';
	let { state, status, label }: { state?: string; status?: string; label?: string } = $props();
	const key = $derived((state?.trim() || status?.trim() || '').toLowerCase());
	const tone = $derived.by(() => {
		if (
			[
				'needs-input',
				'needs you',
				'needs-you',
				'waiting',
				'paused',
				'blocked',
				'in review',
				'in-review'
			].includes(key)
		)
			return 'warn';
		if (['running', 'working', 'scheduled', 'in-progress', 'in_progress', 'active'].includes(key))
			return 'info';
		if (['done', 'ready', 'approved', 'complete', 'verified'].includes(key)) return 'ok';
		if (['failed', 'error'].includes(key)) return 'error';
		return 'neutral';
	});
</script>

<hx-span
	class="status-label"
	data-part="StatusLabel"
	data-field="status"
	data-harness-component="status-label"
	data-status={key}
	data-tone={tone}
	><Pill variant="compact" {tone} state={key}
		>{label?.trim() || status?.trim() || state?.trim() || 'Unavailable'}</Pill
	></hx-span
>

<style>
	.status-label {
		display: inline-flex;
	}
	.status-label :global(.pill) {
		display: inline-flex;
		align-items: center;
		max-width: 100%;
		padding: var(--hx-space-2) var(--hx-space-9);
		border-radius: var(--hx-radius-pill);
		background: var(--hx-color-border);
		color: inherit;
		font-size: var(--hx-type-size-xs);
		line-height: var(--hx-style-leading-normal);
		font-weight: var(--hx-style-weight-semibold);
		overflow-wrap: anywhere;
	}
	[data-tone='warn'] {
		color: var(--hx-color-warning);
	}
	[data-tone='info'] {
		color: var(--hx-color-info);
	}
	[data-tone='ok'] {
		color: var(--hx-color-success);
	}
	[data-tone='error'] {
		color: var(--hx-color-error-ink);
	}
	.status-label:not([data-tone='neutral']) :global(.pill) {
		background: color-mix(in srgb, currentColor 14%, transparent);
	}
</style>
