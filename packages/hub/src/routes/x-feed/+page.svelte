<!-- @harness-tier page -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_ecafzntay4 -->
<script lang="ts">
	import HubFrame from '../../components/shared-primitives/HubFrame.svelte';
	import XFeedPanel from '../../components/agents-providers/XfeedPanel.svelte';
	import type { PageProps } from './$types';
	let { data, form }: PageProps = $props();
</script>

<svelte:head><title>Harness · X feed</title></svelte:head>

<HubFrame section="X feed">
	<XFeedPanel {...data} snapshot={form?.snapshot} error={form?.error} />
</HubFrame>
