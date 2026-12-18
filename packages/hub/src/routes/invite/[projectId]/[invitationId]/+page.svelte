<!-- @harness-tier page -->
<!-- @harness-atoms ../../../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_phov5plaq2 -->
<script lang="ts">
	import { page } from '$app/state';
	import HubInviteRouteView from '../../../../components/projects-sessions/HubInviteRouteView.svelte';
</script>

<svelte:head><title>Harness · Invitation</title></svelte:head>
<HubInviteRouteView
	projectId={page.params.projectId ?? ''}
	invitationId={page.params.invitationId ?? ''}
/>
