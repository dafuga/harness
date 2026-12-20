<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import { onMount } from 'svelte';
	import {
		timelinePlayer,
		type TimelineScene
	} from '$reports/lib/projects-sessions/hub-home/TimelinesFactory';
	import '../../../../../../designs/prototype-player/1.0.0/timeline-player.css';
	let { scenes, start }: { scenes: TimelineScene[]; start: string } = $props();
	let root: HTMLElement;
	onMount(() => {
		const stage = document.createElement('section');
		stage.className = 'timeline-scene';
		const player = timelinePlayer.mount(root, scenes, {
			stage,
			start,
			onState(
				state: string,
				step: { text: string; who?: string },
				context: { conversation: TimelineScene }
			) {
				const scene = context.conversation;
				const speaker =
					step.who === 'host'
						? scene.speakers.host.name
						: step.who === 'guest'
							? scene.speakers.guest.name
							: scene.title;
				const title = document.createElement('strong'),
					line = document.createElement('p'),
					phase = document.createElement('small');
				title.textContent = speaker;
				line.textContent = step.text;
				phase.textContent = state;
				const prior = stage.querySelector('aside');
				stage.replaceChildren(title, line, phase);
				if (prior) stage.appendChild(prior);
			},
			onOverlays(overlays: { id: string }[]) {
				const overlay = stage.querySelector('aside') ?? document.createElement('aside');
				overlay.textContent = overlays.map((o) => o.id).join(' · ');
				stage.appendChild(overlay);
			}
		});
		return () => player.destroy();
	});
</script>

<hx-div
	bind:this={root}
	class="timeline"
	data-part="TimelinePlayer"
	data-harness-component="timeline-player"
></hx-div>

<style>
	.timeline {
		min-height: 360px;
		min-width: 0;
		--tlp-accent: var(--hx-color-primary);
		--tlp-on-accent: var(--hx-color-primary-contrast);
		--tlp-ink: var(--hx-color-text);
		--tlp-mute: var(--hx-color-text-muted);
		--tlp-soft: color-mix(in srgb, var(--hx-color-primary) 16%, var(--hx-color-background));
		--tlp-line: var(--hx-color-border-strong);
		--tlp-good: var(--hx-color-success);
		--tlp-height: clamp(360px, 68dvh, 680px);
		--tlp-bg: var(--hx-color-background);
	}
	.timeline :global(.timeline-scene) {
		padding: 16px;
		overflow: auto;
		overflow-wrap: anywhere;
		border-radius: 14px;
		border: 1px solid var(--hx-color-border-strong);
	}
	.timeline :global(.timeline-scene p) {
		margin: 12px 0;
		white-space: pre-wrap;
	}
	.timeline :global(.timeline-scene small) {
		color: var(--hx-color-text-muted);
	}
</style>
