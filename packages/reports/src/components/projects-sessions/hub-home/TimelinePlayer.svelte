<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import { timelinePlayer } from '$reports/lib/projects-sessions/hub-home/timelinesView';
	import type { TimelineScene } from '$reports/lib/projects-sessions/hub-home/TimelinesFactory';
	import EmptyMessage from './EmptyMessage.svelte';
	import '../../../../../../designs/prototype-player/1.0.0/timeline-player.css';

	let { scenes, start }: { scenes: TimelineScene[]; start: string } = $props();
	let root = $state<HTMLElement>();
	const hasInvalid = $derived(scenes.some((scene) => timelinePlayer.validate(scene).length > 0));

	function renderStage(
		stage: HTMLElement,
		state: string,
		step: { text: string; who?: string },
		context: { conversation: TimelineScene }
	) {
		const scene = context.conversation;
		const speakers = scene.speakers as Record<string, { name?: string } | undefined>;
		const speaker = (step.who && speakers?.[step.who]?.name) || scene.title;
		const title = document.createElement('strong');
		const line = document.createElement('p');
		const phase = document.createElement('small');
		title.textContent = speaker;
		line.textContent = step.text;
		phase.textContent = state;
		stage.setAttribute('aria-label', scene.title);
		const prior = stage.querySelector('aside');
		stage.replaceChildren(title, line, phase);
		if (prior) stage.appendChild(prior);
	}

	function renderOverlays(stage: HTMLElement, overlays: { id: string }[]) {
		const existing = stage.querySelector('aside');
		const labels = overlays.map((overlay) => overlay.id.trim()).filter(Boolean);
		if (!labels.length) {
			existing?.remove();
			return;
		}
		const overlay = existing ?? document.createElement('aside');
		overlay.textContent = labels.join(' · ');
		stage.appendChild(overlay);
	}

	$effect(() => {
		const target = root;
		const currentScenes = scenes;
		const requestedStart = start;
		if (!target || !currentScenes.length || hasInvalid) return;
		const stage = document.createElement('section');
		stage.className = 'timeline-scene';
		const initialStart = currentScenes.some((scene) => scene.id === requestedStart)
			? requestedStart
			: currentScenes[0].id;
		const player = timelinePlayer.mount(target, currentScenes, {
			stage,
			start: initialStart,
			onState(
				state: string,
				step: { text: string; who?: string },
				context: { conversation: TimelineScene }
			) {
				renderStage(stage, state, step, context);
			},
			onOverlays(overlays: { id: string }[]) {
				renderOverlays(stage, overlays);
			}
		});
		return () => player.destroy();
	});
</script>

{#if !scenes.length}
	<hx-div data-part="TimelinePlayer" data-harness-component="timeline-player">
		<EmptyMessage kind="empty" text="No conversations available." />
	</hx-div>
{:else if hasInvalid}
	<hx-div data-part="TimelinePlayer" data-harness-component="timeline-player">
		<EmptyMessage kind="error" text="Timeline unavailable." />
	</hx-div>
{:else}
	<hx-div
		bind:this={root}
		class="timeline"
		data-part="TimelinePlayer"
		data-harness-component="timeline-player"
	></hx-div>
{/if}

<style>
	.timeline {
		min-height: var(--hx-layout-timeline-height);
		min-width: 0;
		--tlp-accent: var(--hx-color-primary);
		--tlp-on-accent: var(--hx-color-primary-contrast);
		--tlp-ink: var(--hx-color-text);
		--tlp-mute: var(--hx-color-text-muted);
		--tlp-soft: color-mix(in srgb, var(--hx-color-primary) 16%, var(--hx-color-background));
		--tlp-line: var(--hx-color-border-strong);
		--tlp-good: var(--hx-color-success);
		--tlp-height: var(--hx-layout-timeline-height);
		--tlp-bg: var(--hx-color-background);
		height: var(--hx-layout-timeline-height);
		flex: 1 1 auto;
		max-width: 1384px;
	}
	.timeline :global(.timeline-scene) {
		padding: var(--hx-space-16);
		overflow: auto;
		overflow-wrap: anywhere;
		border-radius: var(--hx-radius-sheet);
		border: var(--hx-border-thin) solid var(--hx-color-border-strong);
		min-height: 480px;
		flex: 1 1 auto;
		height: 100%;
	}
	.timeline :global(.timeline-scene p) {
		margin: var(--hx-space-12) 0;
		white-space: pre-wrap;
	}
	.timeline :global(.timeline-scene small) {
		color: var(--hx-color-text-muted);
	}
	.timeline :global(.timeline-scene aside) {
		margin-top: var(--hx-space-12);
		padding-top: var(--hx-space-8);
		border-top: var(--hx-border-thin) solid var(--hx-color-border);
		color: var(--hx-color-text-muted);
		font-size: var(--hx-type-size-compact);
	}
	.timeline :global(.tlp-lines .tlp-say) {
		background: var(--hx-color-surface);
	}
	.timeline :global(.tlp-map button:hover) {
		background: var(--hx-color-hover);
	}
	.timeline :global(.tlp-dock) {
		position: static;
		box-shadow: none;
	}
	.timeline :global(.tlp-ctl) {
		flex-wrap: wrap;
		row-gap: var(--hx-space-8);
	}
	.timeline :global(.tlp-time) {
		flex: 1 0 auto;
	}
</style>
