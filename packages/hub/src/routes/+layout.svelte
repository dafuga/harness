<!-- @harness-tier layout -->
<!-- @harness-atoms ../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_6bq2jpavns -->
<script lang="ts">
	import { onMount, untrack, type Snippet } from 'svelte';
	import { page } from '$app/state';
	import DeviceApprovalInbox from '$desktop/components/accounts-access/DeviceApprovalInbox.svelte';
	import '$desktop/lib/styles/workspace.css';
	import '$desktop/lib/styles/design.css';
	import '../lib/styles/hub.css';
	import '../lib/styles/hub-list.css';
	import { provideBrowser } from './browserContext';
	import { provideHomeCosChat } from '$reports/components/projects-sessions/hub-home/hubHomeChatContext.svelte';
	import { provideHubHomeSource } from '../components/projects-sessions/hubHomeSource.svelte';
	import { homeOutgoing } from '../components/projects-sessions/hubHomeClient';
	import HubAgentDock from '../components/projects-sessions/HubAgentDock.svelte';
	import { hubDockPage } from '../utils/networking-security/hubDockPage';
	let { children }: { children: Snippet } = $props();
	const browser = provideBrowser();
	const { session } = browser;
	const nativeReturn = $derived(
		page.url.pathname.startsWith('/native/') && page.url.searchParams.get('return') === '1'
	);
	const approver = $derived(!nativeReturn && session.status?.deviceApproval ? session.actor : null);
	const docked = $derived(hubDockPage(page.route.id));
	const source = provideHubHomeSource(browser, () => (docked ? session.actor?.id : undefined));
	// An answer given on Home and in the dock is the same answer.
	const outgoingEnabled = $derived(source.home?.outgoingDrafts === true);
	const outgoing = $derived(
		outgoingEnabled && session.actor?.id ? homeOutgoing(browser.api) : undefined
	);
	provideHomeCosChat(source.refresh, () => outgoing);
	onMount(() => void session.refresh());

	$effect(() => {
		const account = session.status?.deviceApproval ? session.identity?.id : null;
		if (!account || nativeReturn) return;
		const check = () => {
			const state = session.deviceApproval.result?.state;
			if (!session.busy && (!state || state === 'waiting-for-approval')) void session.checkDevice();
		};
		untrack(check);
		const deviceTimer = setInterval(check, 1500);
		const authTimer = setInterval(() => {
			if (!session.actor && !session.busy) void session.check();
		}, 15_000);
		return () => {
			clearInterval(deviceTimer);
			clearInterval(authTimer);
		};
	});
</script>

{#if approver && page.url.pathname !== '/'}
	{@const account = approver.id}
	{#key account}
		<DeviceApprovalInbox
			request={(call, event) => session.deviceApproval.review(account, call, event)}
		/>
	{/key}
{/if}
{@render children()}
{#if session.actor && docked}
	{#key session.actor.id}<HubAgentDock />{/key}
{/if}
