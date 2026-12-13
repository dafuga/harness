<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	import HubPages from '$reports/built/HubPages.svelte';
	import { resolveHubPagesActivation } from './hubPagesActivation';
	import type { HubPagesActivationProps, HubPagesProps } from './HubPagesActivation.types';

	let { children, pathname, actorId, deps, liveTick = 0 }: HubPagesActivationProps = $props();
	let activated = $state<HubPagesProps | null>(null);
	let asked = 0;

	// One strict resolution per signed-in account, pathname, and live tick.
	// Pending, signed-out, unmapped, and rejected resolutions all keep the
	// original children; a result for a previous account, path, or tick is
	// dropped. The tick only re-runs resolution when live records land.
	$effect(() => {
		const actor = actorId;
		const path = pathname;
		const bundle = deps;
		const tick = liveTick;
		activated = null;
		const turn = ++asked;
		if (actor === null || bundle === null) return;
		void resolveHubPagesActivation(bundle, actor, path).then((props) => {
			if (
				turn === asked &&
				actor === actorId &&
				path === pathname &&
				tick === liveTick &&
				props !== null
			) {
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
