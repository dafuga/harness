<!-- @harness-tier layout -->
<!-- @harness-atoms ../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_6bq2jpavns -->
<script lang="ts">
	import { onMount, type Snippet } from 'svelte';
	import '$desktop/lib/styles/workspace.css';
	import '$desktop/lib/styles/design.css';
	import '../lib/styles/hub.css';
	import '../lib/styles/hub-list.css';
	import { provideBrowser } from './browserContext';
	import { page } from '$app/state';
	import { provideHomeCosChat } from '$reports/components/projects-sessions/hub-home/hubHomeChatContext.svelte';
	import { provideHubHomeSource } from '../components/projects-sessions/hubHomeSource.svelte';
	import { homeOutgoing } from '../components/projects-sessions/hubHomeClient';
	import HubLoginIndicator from '$reports/components/projects-sessions/hub-home/HubLoginIndicator.svelte';
	import { provideHomeDeviceLogin } from '$reports/components/projects-sessions/hub-home/hubHomeDeviceLoginContext';
	import HubAgentDock from '../components/projects-sessions/HubAgentDock.svelte';
	import { hubDockPage } from '../utils/networking-security/hubDockPage';
	let { children }: { children: Snippet } = $props();
	const browser = provideBrowser();
	const { session } = browser;
	const docked = $derived(hubDockPage(page.route.id));
	const source = provideHubHomeSource(browser, () => (docked ? session.actor?.id : undefined));
	// An answer given on Home and in the dock is the same answer.
	const outgoingEnabled = $derived(source.home?.outgoingDrafts === true);
	const outgoing = $derived(
		outgoingEnabled && session.actor?.id ? homeOutgoing(browser.api) : undefined
	);
	provideHomeCosChat(source.refresh, () => outgoing);
	provideHomeDeviceLogin(source.startDeviceLogin);
	onMount(() => void session.refresh());
</script>

{#if session.actor && docked}
	<HubLoginIndicator live={source.live?.snapshot?.liveOverview} />
{/if}
{@render children()}
{#if session.actor && docked}
	{#key session.actor.id}<HubAgentDock />{/key}
{/if}
