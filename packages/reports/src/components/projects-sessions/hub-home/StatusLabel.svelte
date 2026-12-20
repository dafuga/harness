<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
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
	.status-label :global(.pill) {
		display: inline-flex;
		align-items: center;
		max-width: 100%;
		padding: 2px 9px;
		border-radius: 99px;
		background: var(--raised, var(--oh-line, #30302e));
		color: inherit;
		font-size: 12px;
		line-height: 1.5;
		font-weight: 600;
		overflow-wrap: anywhere;
	}
	[data-tone='warn'] {
		color: var(--warn, var(--oh-warn, #f3ad41));
	}
	[data-tone='info'] {
		color: var(--info, var(--oh-info, #73b7ff));
	}
	[data-tone='ok'] {
		color: var(--ok, var(--oh-ok, #34d399));
	}
	[data-tone='error'] {
		color: var(--err, #ff7a80);
	}
	.status-label:not([data-tone='neutral']) :global(.pill) {
		background: color-mix(in srgb, currentColor 14%, transparent);
	}
</style>
