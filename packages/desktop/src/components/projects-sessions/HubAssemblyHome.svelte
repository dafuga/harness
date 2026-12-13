<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	import { onMount, type Snippet } from 'svelte';
	import HubPages from '$reports/built/HubPages.svelte';
	import { hubPageForRoute } from '$reports/built/hubPagesRoutes';
	import type { HubPageId, HubPagesProps } from '$reports/built/HubPages.types';
	import {
		hubRouteForPage,
		hubViewReady,
		resolveMacHubAssembly
	} from '../../utils/projects-sessions/hubAssemblyAdapter';
	import type { HubRequestFn } from '../../utils/projects-sessions/hubAssemblyAdapter.types';

	let { hubRequest, fallback }: { hubRequest: HubRequestFn; fallback: Snippet } = $props();

	let page = $state<HubPageId>('home');
	let props = $state<HubPagesProps>();
	let started = $state(false);

	async function show(next: HubPageId): Promise<void> {
		try {
			const result = await resolveMacHubAssembly(hubRequest, next);
			if (next !== page) return;
			props = result.props;
			if (hubViewReady(result.props, next)) started = true;
		} catch {
			// Load failure fails closed: the fallback home stays, nothing is fabricated.
		}
	}

	function navigate(event: MouseEvent): void {
		const anchor = (event.target as Element | null)?.closest?.('a[href]');
		const href = anchor?.getAttribute('href');
		const target = href ? hubPageForRoute(href) : null;
		if (!target || target === page) return;
		event.preventDefault();
		page = target;
		void show(target);
	}

	onMount(() => void show('home'));
</script>

{#if started && props}
	<hx-div onclickcapture={navigate}>
		<HubPages {...props} {page} pathname={hubRouteForPage(page)} />
	</hx-div>
{:else}
	{@render fallback()}
{/if}
