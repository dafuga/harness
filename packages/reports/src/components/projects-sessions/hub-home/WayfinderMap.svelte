<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import type { MapSummary } from '$reports/lib/projects-sessions/hub-home/PlansFactory';
	let { map }: { map: MapSummary } = $props();
	const progress = $derived(map.progress);
	const done = $derived(progress?.done);
	const total = $derived(progress?.total);
</script>

<hx-a
	href={map.url}
	target="_blank"
	rel="noopener noreferrer"
	data-harness-component="wayfinder-map"
>
	<hx-span>Wayfinder map</hx-span>
	<hx-strong>{map.title}</hx-strong>
	{#if progress && done != null && total != null && done >= 0 && total >= done}
		{#if total > 0}<hx-span class="track"
				><hx-span class="fill" style:width={(100 * done) / total + '%'}></hx-span></hx-span
			>{/if}
		<hx-span
			>{done} of {total} tickets done{#if progress.working != null}
				· {progress.working} working{/if}{#if progress.blocked != null}
				· {progress.blocked} blocked{/if}</hx-span
		>
		{#if progress.error || progress.failedAt}<hx-span
				>Last known counts · update unavailable</hx-span
			>{/if}
	{:else}<hx-span>Ticket counts unavailable</hx-span>{/if}
</hx-a>

<style>
	a {
		display: grid;
		gap: 8px;
		min-width: 0;
		overflow-wrap: anywhere;
		text-decoration: none;
		color: inherit;
		border-radius: 12px;
		border: 1px solid var(--oh-line);
		padding: 12px;
		background: var(--oh-card);
		margin-bottom: 10px;
	}
	a:hover {
		border-color: var(--oh-warn);
	}
	span {
		font-size: 13px;
		color: var(--oh-muted);
	}
	.track,
	.fill {
		display: block;
		height: 6px;
		border-radius: 8px;
		background: var(--oh-line);
	}
	.fill {
		background: var(--oh-ok);
	}
</style>
