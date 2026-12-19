<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	import LoginPanel from '../accounts-access/login-panel/LoginPanel.svelte';
	import SignInPage from '../accounts-access/SignInPage.svelte';
	import type { HubPageId } from '$reports/components/projects-sessions/hub-home/hubPagesShell.types';
	import { browserContext } from '../../utils/development-tooling/browserContext';
	import HubHome from './HubHome.svelte';

	let { defaultPage = 'home' }: { defaultPage?: HubPageId } = $props();
	const { session } = browserContext();
</script>

<svelte:head><title>{session.actor ? 'Harness · Home' : 'Harness · Sign in'}</title></svelte:head>
{#if session.actor}
	{#key session.actor.id}<HubHome {defaultPage} />{/key}
{:else if session.status || session.error}
	<SignInPage><LoginPanel compact /></SignInPage>
{:else}
	<hx-main aria-busy="true" aria-label="Loading Harness"></hx-main>
{/if}
