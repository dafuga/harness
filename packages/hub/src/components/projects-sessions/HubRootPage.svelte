<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	import { page } from '$app/state';
	import { views, pageIO } from './HubRootPage.views';
	import { pageActions } from '../../../../engine/src/lib/development-tooling/pageActions';
	import EmptyMessage from '$reports/components/projects-sessions/hub-home/EmptyMessage.svelte';
	import AppShell from '$reports/components/projects-sessions/hub-home/AppShell.svelte';
	import LoginPanel from '../accounts-access/login-panel/LoginPanel.svelte';
	import SignInPage from '../accounts-access/SignInPage.svelte';
	import type { HubPageId } from '$reports/components/projects-sessions/hub-home/hubPagesShell.types';
	import { browserContext } from '../../utils/development-tooling/browserContext';
	import { browser, version } from '$app/environment';
	import { hostedPreviewKey } from '$reports/components/projects-sessions/hub-home/AppWindow';
	import type { HostedPreview } from '$reports/components/projects-sessions/hub-home/AppWindow.types';
	import { onMount, setContext, type Component } from 'svelte';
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
	// Last, so page styles keep their place after the shell's: some rules differ only by order.
	import generated from 'virtual:harness-views';

	let { defaultPage = 'home' }: { defaultPage?: HubPageId } = $props();
	const { api, session } = browserContext();
	const key = $derived(page.url.searchParams.get('page') ?? '');
	const Generated = $derived(Object.hasOwn(generated, key) ? generated[key] : undefined);
	const plan = $derived(Generated && views.pages[key]);
	const seed = $derived(page.data.view);
	let values = $derived(seed?.page === key && seed.actor === session.actor?.id ? seed.data : null);
	let local = $derived({ ...(seed?.actor === session.actor?.id ? plan?.local : {}) });
	let failure = $state(false);
	let pending = $state(false);
	let ready = $state(false);
	onMount(() => {
		ready = true;
	});
	const events = $derived.by(() => {
		if (!ready || pending || !plan || !values) return {};
		const run = pageActions(key, plan, pageIO(api));
		const current = seed;
		return Object.fromEntries(
			Object.keys(plan.actions).map((name) => [
				name,
				async (event: unknown) => {
					if (pending || !values || seed !== current) return;
					pending = true;
					failure = false;
					try {
						const change = await run(name, event, values);
						if (seed !== current || current?.actor !== session.actor?.id) return;
						if (change.data) values = change.data;
						if (change.local) local = { ...local, ...change.local };
					} catch {
						if (seed === current) failure = true;
					} finally {
						pending = false;
					}
				}
			])
		);
	});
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
	{#if Generated && plan}
		<hx-main class="oh-page settings generated-view" data-page={key} aria-busy={!ready || pending}>
			<hx-a href="/">Harness Hub</hx-a>
			{#if values}
				<Generated vm={{ copy: plan.copy, data: values, local, actions: events }} />
				{#if failure}<EmptyMessage
						kind="error"
						text="Could not confirm this change. Reload to check."
					/>{/if}
			{:else}
				<EmptyMessage kind="error" text="This page is unavailable." />
			{/if}
		</hx-main>
	{:else}
		{#key session.actor.id}<HubHome {defaultPage} {...services} />{/key}
	{/if}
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

<style>
	.oh-page.generated-view {
		margin: 0 auto;
		padding: var(--hx-space-24);
	}
	.generated-view a {
		color: var(--hx-color-primary);
	}
</style>
