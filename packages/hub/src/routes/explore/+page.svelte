<!-- @harness-tier page -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	import HubAppShell from '../../built/components/shell/HubAppShell.svelte';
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

<HubAppShell activeNav="explore" title="Explore">
	<HubExplorePartsPage snapshot={data.snapshot} initialTab={data.initialTab} />
</HubAppShell>
