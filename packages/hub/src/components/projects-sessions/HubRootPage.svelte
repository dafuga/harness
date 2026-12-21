<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	import AppShell from '$reports/components/projects-sessions/hub-home/AppShell.svelte';
	import LoginPanel from '../accounts-access/login-panel/LoginPanel.svelte';
	import SignInPage from '../accounts-access/SignInPage.svelte';
	import type { HubPageId } from '$reports/components/projects-sessions/hub-home/hubPagesShell.types';
	import { browserContext } from '../../utils/development-tooling/browserContext';
	import { browser, version } from '$app/environment';
	import { hostedPreviewKey } from '$reports/components/projects-sessions/hub-home/AppWindow';
	import type { HostedPreview } from '$reports/components/projects-sessions/hub-home/AppWindow.types';
	import { setContext, type Component } from 'svelte';
	import {
		homeTaskCounter,
		type HomeTaskCounter
	} from '$reports/components/projects-sessions/hub-home/homePageData';
	import { buildReplyPairs } from '$reports/components/projects-sessions/hub-home/hubPersonalWorkspace';
	import { openTaskCount, personalTaskSession } from '../../lib/factories/TasksFactory';
	import * as computers from '../../lib/factories/ComputersFactory';
	import * as settings from '$reports/lib/projects-sessions/hub-home/SettingsFactory';
	import { explorerParts } from '$reports/lib/projects-sessions/hub-home/ProjectsFactory';
	import type { HubHomeServices } from './hubHomeSource.types';
	import HubHome from './HubHome.svelte';

	let { defaultPage = 'home' }: { defaultPage?: HubPageId } = $props();
	const { api, session } = browserContext();
	const services: HubHomeServices = {
		computers,
		readExplorer: async () => explorerParts(await api.get('/api/explore')),
		settingsStorage: settings,
		taskPreferences: { read: settings.readTaskPreferences, save: settings.saveTaskPreferences },
		openPersonalTasks: personalTaskSession
	};
	// The hosted preview mounts Home without props, so it gets the same factory-backed services.
	const HostedHome: Component = (internals, props) => HubHome(internals, { ...props, ...services });
	if (browser)
		setContext<HostedPreview>(hostedPreviewKey, {
			component: HostedHome,
			projectId: 'harness',
			origin: location.origin,
			version
		});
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
{#if session.status?.devicePairing}
	<AppShell
		publicOnly
		activePage="home"
		scope="both"
		alerts={{ overloaded: 0, needsYou: 0, remindersDue: 0 }}
		onNavigate={() => {}}
		onScopeChange={() => {}}
	>
		<SignInPage
			pairing={{
				code: session.status.devicePairing.code,
				onNewCode: () => void session.refresh(),
				onLogout: () => void session.signOut()
			}}
		/>
	</AppShell>
{:else if session.actor}
	{#key session.actor.id}<HubHome {defaultPage} {...services} />{/key}
{:else if session.status || session.error}
	<AppShell
		publicOnly
		activePage="home"
		scope="both"
		alerts={{ overloaded: 0, needsYou: 0, remindersDue: 0 }}
		onNavigate={() => {}}
		onScopeChange={() => {}}
	>
		<SignInPage><LoginPanel compact /></SignInPage>
	</AppShell>
{:else}
	<hx-main aria-busy="true" aria-label="Loading Harness"></hx-main>
{/if}
