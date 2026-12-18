<!-- @harness-tier page -->
<!-- @harness-atoms ../../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_ubktxpp6mt -->
<script lang="ts">
	import { page } from '$app/state';
	import HubNativeHandoffRouteView from '../../../components/accounts-access/HubNativeHandoffRouteView.svelte';
</script>

<svelte:head><title>Harness · Connect a Harness device</title></svelte:head>
<HubNativeHandoffRouteView
	handoffId={page.params.handoffId ?? ''}
	browserReturn={page.url.searchParams.get('return') === '1'}
/>
