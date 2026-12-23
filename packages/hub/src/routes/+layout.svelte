<!-- @harness-tier layout -->
<!-- @harness-atoms ../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_6bq2jpavns -->
<script lang="ts">
	import { onMount, untrack, type Snippet } from 'svelte';
	import '$desktop/lib/styles/workspace.css';
	import '$desktop/lib/styles/design.css';
	import '../lib/styles/hub.css';
	import '../lib/styles/hub-list.css';
	import { provideBrowser } from './browserContext';
	import { page } from '$app/state';
	import { provideHomeCosChat } from '$reports/components/projects-sessions/hub-home/hubHomeChatContext.svelte';
	import { provideHubHomeSource } from '../components/projects-sessions/hubHomeSource.svelte';
	import { homeOutgoing } from '../components/projects-sessions/hubHomeClient';
	import HubAgentDock from '../components/projects-sessions/HubAgentDock.svelte';

	import { hubDockPage } from '../utils/networking-security/hubDockPage';

	import type { LayoutData } from './$types';
	let { children, data }: { children: Snippet; data: LayoutData } = $props();
	const initial = untrack(() => data.initial);
	const browser = provideBrowser();
	const { session } = browser;
	session.status = initial ? initial.status : session.status;
	const docked = $derived(hubDockPage(page.route.id));
	const source = provideHubHomeSource(
		browser,
		() => (docked ? session.actor?.id : undefined),
		initial
	);
	// An answer given on Home and in the dock is the same answer.
	const outgoingEnabled = $derived(source.home?.outgoingDrafts === true);
	const outgoing = $derived(
		outgoingEnabled && session.actor?.id ? homeOutgoing(browser.api) : undefined
	);
	provideHomeCosChat(source.refresh, () => outgoing);
	onMount(() => void session.refresh());
</script>

{@render children()}
{#if session.actor && docked}
	{#key session.actor.id}<HubAgentDock />{/key}
{/if}
