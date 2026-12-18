<!-- @harness-tier page -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_yd5wcp6sz3 -->
<!-- @harness-view overview -->
<script lang="ts">
	import { page } from '$app/state';
	import HubTrackerOverviewRouteView from '../../components/projects-sessions/HubTrackerOverviewRouteView.svelte';
</script>

<!-- The harness-build slot lives in app.html; `verify stamp` writes the build identity there. -->
<svelte:head><title>Harness · Project overview</title></svelte:head>
<HubTrackerOverviewRouteView project={page.url.searchParams.get('project') || undefined} />
