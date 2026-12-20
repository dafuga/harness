<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	import LoginPanel from '../accounts-access/login-panel/LoginPanel.svelte';
	import SignInPage from '../accounts-access/SignInPage.svelte';
	import type { HubPageId } from '$reports/components/projects-sessions/hub-home/hubPagesShell.types';
	import { browserContext } from '../../utils/development-tooling/browserContext';
	import { setContext } from 'svelte';
	import {
		homeTaskCounter,
		type HomeTaskCounter
	} from '$reports/components/projects-sessions/hub-home/homePageData';
	import { buildReplyPairs } from '$reports/components/projects-sessions/hub-home/hubPersonalWorkspace';
	import { openTaskCount } from '../../lib/factories/TasksFactory';
	import HubHome from './HubHome.svelte';

	let { defaultPage = 'home' }: { defaultPage?: HubPageId } = $props();
	const { session } = browserContext();
	setContext<HomeTaskCounter>(homeTaskCounter, (view, personal, scope) =>
		openTaskCount({
			scope,
			openAsks: view.openAsks,
			pastDue: view.pastDue,
			agents: view.agents,
			plans: view.plans,
			schedule: view.schedule,
			now: view.now,
			liveOverview: view.computers?.snapshot?.liveOverview,
			replyPairs: buildReplyPairs(personal)
		})
	);
</script>

<svelte:head><title>{session.actor ? 'Harness · Home' : 'Harness · Sign in'}</title></svelte:head>
{#if session.actor}
	{#key session.actor.id}<HubHome {defaultPage} />{/key}
{:else if session.status || session.error}
	<SignInPage><LoginPanel compact /></SignInPage>
{:else}
	<hx-main aria-busy="true" aria-label="Loading Harness"></hx-main>
{/if}
