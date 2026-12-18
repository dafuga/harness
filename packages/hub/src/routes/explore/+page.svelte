<!-- @harness-tier page -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	import HubExplorePartsPage from '../../built/pages/HubExplorePartsPage.svelte';
	import type { LiveProjectPartsSnapshot } from '../../lib/explorer/readLiveProjectParts.types';

	let {
		data
	}: {
		data: {
			snapshot: LiveProjectPartsSnapshot;
			initialTab: 'pages' | 'components' | 'factories';
		};
	} = $props();
</script>

<HubExplorePartsPage snapshot={data.snapshot} initialTab={data.initialTab} />
