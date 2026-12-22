<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import { iconFor } from '$reports/lib/projects-sessions/hub-home/platformsView';
	import type { Platform } from '$reports/lib/projects-sessions/hub-home/PlatformsFactory';
	let { platforms, choose }: { platforms: Platform[]; choose: (id: string) => void } = $props();
</script>

{#if platforms.length}
	<hx-div class="pf-box" data-part="PlatformBadges">
		<hx-div class="pf-row"
			><hx-h3>Runs on</hx-h3><hx-span class="pd-pill"
				>{platforms.length > 1 ? 'Shared' : 'Only here'}</hx-span
			></hx-div
		>
		<hx-div class="pf-row">
			{#each platforms as p}
				<hx-button type="button" onclick={() => choose(p.id)}>
					<hx-svg
						width="17"
						height="17"
						viewBox="0 0 24 24"
						stroke="currentColor"
						fill="none"
						stroke-width="1.7"
						aria-hidden="true"><hx-svg-path d={iconFor(p.id)} /></hx-svg
					>
					{p.name}</hx-button
				>
			{/each}
		</hx-div></hx-div
	>
{/if}
