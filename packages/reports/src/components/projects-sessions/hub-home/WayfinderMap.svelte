<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import {
		buildMapSegments,
		formatMapReadAt,
		isValidMapProgress,
		type MapSummary
	} from '$reports/lib/projects-sessions/hub-home/PlansFactory';
	let { map }: { map: MapSummary } = $props();
	const progress = $derived(map.progress);
	const valid = $derived(isValidMapProgress(progress));
	const segments = $derived(
		isValidMapProgress(progress)
			? buildMapSegments({
					total: progress.total,
					done: progress.done,
					working: progress.working,
					blocked: progress.blocked
				})
			: []
	);
	const readAt = $derived(formatMapReadAt(progress?.checkedAt));
	const countsText = $derived(
		isValidMapProgress(progress)
			? [
					`${progress.done} of ${progress.total} tickets done`,
					progress.working != null ? `${progress.working} working` : null,
					progress.blocked != null ? `${progress.blocked} blocked` : null
				]
					.filter(Boolean)
					.join(' · ')
			: ''
	);
	const staleText = $derived(
		['Last known counts', readAt ? `read ${readAt}` : null, 'update unavailable']
			.filter(Boolean)
			.join(' · ')
	);
</script>

<hx-a
	href={map.url}
	target="_blank"
	rel="noopener noreferrer"
	data-harness-component="wayfinder-map"
	data-part="WayfinderMap"
>
	<hx-span>Wayfinder map</hx-span>
	<hx-strong>{map.title}</hx-strong>
	{#if valid && progress}
		{#if segments.length}
			<hx-span
				class="track"
				data-field="map-progress"
				role="img"
				aria-label={`${progress.done} of ${progress.total} tickets done`}
			>
				{#each segments as state, index (index)}
					<hx-span class="segment" data-segment={state}></hx-span>
				{/each}
			</hx-span>
		{/if}
		<hx-span>{countsText}</hx-span>
		{#if progress.error || progress.failedAt}
			<hx-span class="stale">{staleText}</hx-span>
		{/if}
	{:else}<hx-span>Ticket counts unavailable</hx-span>{/if}
</hx-a>

<style>
	a {
		display: grid;
		gap: var(--hx-space-8);
		min-width: 0;
		overflow-wrap: anywhere;
		text-decoration: none;
		color: inherit;
		border-radius: var(--hx-radius-large);
		border: var(--hx-border-thin) solid var(--oh-line, var(--hx-color-border));
		padding: var(--hx-space-12);
		background: var(--oh-card, var(--hx-color-surface));
	}
	a:hover {
		border-color: var(--oh-warn, var(--hx-color-warning));
	}
	span {
		font-size: var(--hx-type-size-compact);
		color: var(--oh-muted, var(--hx-color-text-muted));
	}
	.track {
		display: flex;
		gap: var(--hx-space-3);
	}
	.segment {
		flex: 1;
		min-width: 0;
		height: var(--hx-space-6);
		border-radius: var(--hx-radius-pill);
		background: var(--oh-line, var(--hx-color-border));
	}
	.segment[data-segment='done'] {
		background: var(--oh-ok, var(--hx-color-success));
	}
	.segment[data-segment='working'] {
		background: var(--oh-info, var(--hx-color-info));
	}
	.segment[data-segment='you'] {
		background: var(--hx-color-primary);
	}
	.segment[data-segment='blocked'] {
		background: var(--oh-warn, var(--hx-color-warning));
	}
</style>
