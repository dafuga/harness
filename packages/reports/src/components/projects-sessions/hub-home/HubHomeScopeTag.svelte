<!-- @harness-tier molecule -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import HarnessIcon from '$reports/components/explorer-ui/HarnessIcon.svelte';
	import { homeAreaLabels } from '$reports/lib/projects-sessions/hub-home/homeScope';
	import type { HomeArea } from '$reports/lib/projects-sessions/hub-home/homeScope.types';

	/** No area, no tag: under Work or Personal every row is the same kind. */
	let { area }: { area: HomeArea | undefined } = $props();
</script>

{#if area}
	<hx-span class="hs-tag" data-area={area}>
		<HarnessIcon name={area === 'work' ? 'briefcase' : 'person'} size={12} />{homeAreaLabels[area]}
	</hx-span>
{/if}

<style>
	/* An icon and a word, so the two kinds are never told apart by colour alone. */
	.hs-tag {
		display: inline-flex;
		flex: none;
		align-items: center;
		gap: var(--hx-space-4);
		padding: var(--hx-space-1) var(--hx-space-7) var(--hx-space-1) var(--hx-space-5);
		border-radius: var(--hx-radius-compact);
		font-size: var(--hx-type-size-2xs);
		font-weight: var(--hx-style-weight-semibold);
		line-height: var(--hx-space-16);
		white-space: nowrap;
	}
	.hs-tag[data-area='work'] {
		box-shadow: inset 0 0 0 var(--hx-border-thin) var(--hx-color-border-strong);
		color: var(--hx-color-text-supporting);
	}
	.hs-tag[data-area='personal'] {
		background: var(--hx-color-info-soft);
		color: var(--hx-color-info);
	}
</style>
