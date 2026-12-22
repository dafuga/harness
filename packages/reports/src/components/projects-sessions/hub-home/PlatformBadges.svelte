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

<style>
	.pf-box {
		display: grid;
		gap: var(--hx-space-12);
		padding: var(--hx-space-14) var(--hx-space-14);
		border: var(--hx-border-thin) solid var(--hx-color-border);
		border-radius: var(--hx-radius-sheet);
		background: var(--hx-color-surface);
	}
	.pf-row {
		display: flex;
		flex-wrap: wrap;
		justify-content: flex-start;
		align-items: center;
		gap: var(--hx-space-6);
	}
	h3 {
		margin: 0;
		margin-right: auto;
		font-size: var(--hx-type-size-sm);
	}
	.pd-pill {
		padding: var(--hx-space-4) var(--hx-space-8);
		border-radius: var(--hx-radius-pill);
		background: var(--hx-color-border);
		font-size: var(--hx-type-size-xs);
		font-weight: var(--hx-style-weight-semibold);
		color: var(--hx-color-text-muted);
	}
	button {
		display: inline-flex;
		align-items: center;
		gap: var(--hx-space-8);
		min-height: 34px;
		padding: 0 var(--hx-space-14);
		font: inherit;
		font-size: var(--hx-type-size-sm);
		color: inherit;
		background: transparent;
		border: var(--hx-border-thin) solid var(--hx-color-border);
		border-radius: var(--hx-radius-pill);
		cursor: pointer;
	}
	@media (max-width: 640px) {
		button {
			min-height: 44px;
		}
	}
</style>
