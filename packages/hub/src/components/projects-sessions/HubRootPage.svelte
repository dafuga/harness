<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	import AppShell from '$reports/components/projects-sessions/hub-home/AppShell.svelte';
	import LoginPanel from '../accounts-access/login-panel/LoginPanel.svelte';
	import SignInPage from '../accounts-access/SignInPage.svelte';
	import EmptyMessage from '$reports/components/projects-sessions/hub-home/EmptyMessage.svelte';
	import { resolve } from '$app/paths';
	import { signInState } from '../../lib/factories/signInView';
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
	import { readProjectParts } from '$reports/lib/projects-sessions/hub-home/ProjectsFactory.read';
	import type { HubHomeServices } from './hubHomeSource.types';
	import HubHome from './HubHome.svelte';

	let { defaultPage = 'home' }: { defaultPage?: HubPageId } = $props();
	const { api, session } = browserContext();
	const view = $derived(signInState(session.status, Boolean(session.emailProof)));
	const services: HubHomeServices = {
		computers,
		readExplorer: async () =>
			api.transport
				? readProjectParts(api.transport)
				: explorerParts(await api.get('/api/explore')),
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
{#if session.actor}
	{#key session.actor.id}<HubHome {defaultPage} {...services} />{/key}
{:else}
	<AppShell
		publicOnly
		activePage="home"
		scope="both"
		alerts={{ overloaded: 0, needsYou: 0, remindersDue: 0 }}
		onNavigate={() => {}}
		onScopeChange={() => {}}
	>
		{#if !session.status && session.error}
			<SignInPage title="Sign-in could not load" intro={false}>
				<hx-p class="note">Harness Hub is not answering. Check your connection.</hx-p>
				<hx-button class="go" type="button" onclick={() => void session.refresh()}
					>Try again</hx-button
				>
			</SignInPage>
		{:else if !session.status}
			<SignInPage intro={false}>
				<EmptyMessage kind="loading" text="Checking this device…" />
			</SignInPage>
		{:else if session.emailProof}
			<SignInPage title="Confirm your email address" intro={false}>
				<LoginPanel compact />
			</SignInPage>
		{:else}
			<SignInPage>
				<LoginPanel compact />
				{#if view.screen === 'google'}<hx-a class="no" href={resolve('/about')}>About Harness</hx-a
					>{/if}
			</SignInPage>
		{/if}
	</AppShell>
{/if}
