<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	import HubPages from '$reports/built/HubPages.svelte';
	import { resolveHubPagesActivation } from './hubPagesActivation';
	import type { HubPagesActivationProps, HubPagesProps } from './HubPagesActivation.types';

	let { children, pathname, actorId, deps }: HubPagesActivationProps = $props();
	let activated = $state<HubPagesProps | null>(null);
	let asked = 0;

	// One strict resolution per signed-in account and pathname. Pending,
	// signed-out, unmapped, and rejected resolutions all keep the original
	// children; a result for a previous account or path is dropped.
	$effect(() => {
		const actor = actorId;
		const path = pathname;
		const bundle = deps;
		activated = null;
		const turn = ++asked;
		if (actor === null || bundle === null) return;
		void resolveHubPagesActivation(bundle, actor, path).then((props) => {
			if (turn === asked && actor === actorId && path === pathname && props !== null) {
				activated = props;
			}
		});
		return () => {
			asked++;
		};
	});
</script>

{#if activated !== null}
	<HubPages {...activated} {pathname} />
{:else}
	{@render children()}
{/if}
