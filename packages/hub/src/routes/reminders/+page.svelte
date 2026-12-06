<!-- @harness-tier page -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-view overview -->
<!-- @harness-uid u_hmnqqnhbsd -->
<script lang="ts">
	import HubRemindersPage from '$reports/components/projects-sessions/hub-home/HubRemindersPage.svelte';
	import LoginPanel from '../../components/accounts-access/login-panel/LoginPanel.svelte';
	import HubFrame from '../../components/shared-primitives/HubFrame.svelte';
	import { hubHomeSource } from '../../components/projects-sessions/hubHomeSource.svelte';
	import { browserContext } from '../../utils/development-tooling/browserContext';
	import '$reports/lib/styles/home-scheme.css';
	import '$reports/lib/styles/hub-home/index.css';
	const { session } = browserContext();
	const source = hubHomeSource();
	const snapshot = $derived(source.snapshot);
</script>

<svelte:head><title>Harness · Reminders</title></svelte:head>
<HubFrame section="Reminders">
	{#if session.actor}
		<hx-div class="home-scheme"
			><hx-div class="home-page hh-home">
				<HubRemindersPage
					reminders={snapshot?.reminders ?? null}
					now={source.now}
					send={source.send}
					receipt={source.receipt}
				/>
			</hx-div></hx-div
		>
	{:else}
		<LoginPanel compact />
	{/if}
</HubFrame>
