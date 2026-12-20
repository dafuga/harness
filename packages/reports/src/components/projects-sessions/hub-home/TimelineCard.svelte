<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import { readTimeline, timelineLink } from '$reports/lib/projects-sessions/hub-home/planTimeline';
	import type { TimelineScene } from '$reports/lib/projects-sessions/hub-home/TimelinesFactory';
	import type { HomePlan } from '$reports/lib/projects-sessions/hub-home/hubHome.types';
	import TimelinePlayer from './TimelinePlayer.svelte';

	let { plan }: { plan: HomePlan } = $props();
	const link = $derived(timelineLink(plan));
	const targetPath = $derived(link?.path ?? '');
	const targetRevision = $derived(link?.revision ?? '');
	let selected = $state('');
	let scenes = $state.raw<TimelineScene[]>();
	let failed = $state(false);
	let retry = $state(0);

	const activeSelected = $derived(
		selected && scenes?.some((scene) => scene.id === selected) ? selected : ''
	);

	function sceneMeta(scene: TimelineScene) {
		const count = scene.segments.opening.choice.options.length;
		const endings = `${count} ${count === 1 ? 'ending' : 'endings'}`;
		const summary = scene.summary?.trim();
		return summary ? `${summary} · ${endings}` : endings;
	}

	$effect(() => {
		const path = targetPath;
		const revision = targetRevision;
		void retry;
		selected = '';
		scenes = undefined;
		failed = false;
		if (!path || !revision) return;
		const controller = new AbortController();
		const { signal } = controller;
		void readTimeline({ path, revision }, signal).then(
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

{#if targetPath}
	<hx-section class="timeline-card" aria-label="Timeline" data-part="TimelineCard" data-harness-component="timeline-card">
		{#if failed}
			<hx-p class="error" role="alert">Timeline unavailable.</hx-p>
			<hx-button class="action-btn" type="button" onclick={() => retry++}>Retry</hx-button>
		{:else if !scenes}
			<hx-p role="status">Loading timeline…</hx-p>
		{:else if !scenes.length}
			<hx-p role="status">No conversations in this version.</hx-p>
		{:else if activeSelected}
			<hx-button class="action-btn" type="button" onclick={() => (selected = '')}
				>Back to conversations</hx-button
			>
			<TimelinePlayer {scenes} start={activeSelected} />
		{:else}
			<hx-div class="heading"><hx-h3>Timeline</hx-h3><hx-span>Checked</hx-span></hx-div>
			<hx-p>{plan.title}</hx-p>
			{#each scenes as scene (scene.id)}
				<hx-button class="scene-row" type="button" onclick={() => (selected = scene.id)}
					><hx-div class="scene-copy"
						><hx-strong>{scene.title}</hx-strong><hx-p>{sceneMeta(scene)}</hx-p></hx-div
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
		padding: var(--hx-space-14);
		border: var(--hx-border-thin) solid var(--hx-color-border);
		border-radius: var(--hx-radius-xlarge);
		gap: var(--hx-space-8);
		overflow-wrap: anywhere;
		min-width: 0;
	}
	.heading,
	.scene-row {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: var(--hx-space-12);
	}
	.heading span {
		background: var(--hx-color-success-soft);
		border: var(--hx-border-thin) solid var(--hx-color-success-line);
		color: var(--hx-color-success);
		border-radius: var(--hx-radius-pill);
		padding: var(--hx-space-3) var(--hx-space-9);
		font-size: var(--hx-type-size-xs);
	}
	.scene-copy {
		min-width: 0;
	}
	.scene-row {
		border: 0;
		border-top: var(--hx-border-thin) solid var(--hx-color-border);
		text-align: left;
		background: none;
		color: inherit;
		padding: var(--hx-space-12) 0;
		font: inherit;
		min-height: 44px;
		cursor: pointer;
	}
	.action-btn {
		justify-self: start;
		border: var(--hx-border-thin) solid var(--hx-color-border-strong);
		border-radius: var(--hx-radius-pill);
		background: transparent;
		color: inherit;
		padding: var(--hx-space-8) var(--hx-space-14);
		font: inherit;
		font-size: var(--hx-type-size-sm);
		min-height: 44px;
		cursor: pointer;
	}
	.scene-row:focus-visible,
	.action-btn:focus-visible {
		outline: var(--hx-border-thick) solid var(--hx-color-primary);
		outline-offset: var(--hx-space-2);
	}
	.error {
		color: var(--hx-color-error);
	}
	p {
		margin: var(--hx-space-4) 0 0;
		color: var(--hx-color-text-muted);
		font-size: var(--hx-type-size-sm);
	}
</style>
