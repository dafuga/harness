<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import { readTimeline, timelineLink } from '$reports/lib/projects-sessions/hub-home/planTimeline';
	import type { TimelineScene } from '$reports/lib/projects-sessions/hub-home/TimelinesFactory';
	import type { HomePlan } from '$reports/lib/projects-sessions/hub-home/hubHome.types';
	import TimelinePlayer from './TimelinePlayer.svelte';
	let { plan }: { plan: HomePlan } = $props();
	const link = $derived(timelineLink(plan));
	let selected = $state('');
	let scenes = $state.raw<TimelineScene[]>();
	let failed = $state(false);
	let retry = $state(0);
	$effect(() => {
		const target = link;
		void retry;
		selected = '';
		scenes = undefined;
		failed = false;
		if (!target) return;
		const controller = new AbortController();
		const { signal } = controller;
		void readTimeline(target, signal).then(
			(value) => {
				if (!signal.aborted) scenes = value;
			},
			() => {
				if (!signal.aborted) failed = true;
			}
		);
		return () => controller.abort();
	});
</script>

{#if link}
	<hx-section
		class="timeline-card"
		aria-label="Timeline"
		data-part="TimelineCard"
		data-harness-component="timeline-card"
	>
		{#if failed}
			<hx-p role="alert">Timeline unavailable.</hx-p><hx-button
				type="button"
				onclick={() => retry++}>Retry</hx-button
			>
		{:else if !scenes}<hx-p role="status">Loading timeline…</hx-p>
		{:else if !scenes.length}<hx-p>No conversations in this version.</hx-p>
		{:else if selected}
			<hx-button type="button" onclick={() => (selected = '')}>Back to conversations</hx-button>
			<TimelinePlayer {scenes} start={selected} />
		{:else}
			<hx-div class="heading"><hx-h3>Timeline</hx-h3><hx-span>Checked</hx-span></hx-div>
			<hx-p>{plan.title}</hx-p>
			{#each scenes as scene (scene.id)}
				<hx-button type="button" onclick={() => (selected = scene.id)}
					><hx-div
						><hx-strong>{scene.title}</hx-strong><hx-p
							>{scene.summary} · {scene.segments.opening.choice.options.length} endings</hx-p
						></hx-div
					><hx-span aria-hidden="true">▷</hx-span></hx-button
				>
			{/each}
		{/if}
	</hx-section>
{/if}

<style>
	.timeline-card {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		padding: 14px;
		border: 1px solid var(--hx-color-border);
		border-radius: 16px;
		gap: 8px;
		overflow-wrap: anywhere;
	}
	.heading,
	button {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 12px;
	}
	.heading span {
		background: color-mix(in srgb, currentColor 12%, transparent);
		color: var(--hx-color-success);
		border-radius: 20px;
		padding: 3px 9px;
		font-size: 12px;
	}
	button {
		border: 0;
		border-top: 1px solid var(--hx-color-border);
		text-align: left;
		background: none;
		color: inherit;
		padding: 12px 0;
		font: inherit;
		min-height: 44px;
		cursor: pointer;
	}
	p {
		margin: 4px 0 0;
		color: var(--hx-color-text-muted);
		font-size: 14px;
	}
</style>
