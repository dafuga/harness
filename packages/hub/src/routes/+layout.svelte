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
	import HubAgentDock from '../components/projects-sessions/HubAgentDock.svelte';
	import HubPagesActivation from '../components/projects-sessions/HubPagesActivation.svelte';
	import HubShellHost from '../components/projects-sessions/HubShellHost.svelte';
	import { hubDockPage } from '../utils/networking-security/hubDockPage';
	import hubBindings from '../../../reports/specification/hub-pages-command-bindings.json';
	import { createHubLiveAdapter } from '../built/runtime/hubLiveAdapter';
	import { loadHubStepRegistry } from '$reports/built/runtime/hubStepRegistry';
	import type {
		HubAssemblyDeps,
		HubAssemblyManifest,
		HubStepRegistry
	} from '$reports/built/runtime/hubAssemblyRuntime.types';
	let { children }: { children: Snippet } = $props();
	const browser = provideBrowser();
	const { session } = browser;
	const isPreviewRoute = $derived(
		page.url.pathname === '/preview' || page.url.pathname.startsWith('/preview/')
	);
	const docked = $derived(!isPreviewRoute && hubDockPage(page.route.id));
	const source = provideHubHomeSource(browser, () => (docked ? session.actor?.id : undefined));
	// An answer given on Home and in the dock is the same answer.
	const outgoingEnabled = $derived(source.home?.outgoingDrafts === true);
	const outgoing = $derived(
		outgoingEnabled && session.actor?.id ? homeOutgoing(browser.api) : undefined
	);
	provideHomeCosChat(source.refresh, () => outgoing);
	// Signed-in HubPages activation: real manifest bindings, generated steps,
	// and apilive's live adapter over this session's BrowserApi. Activation
	// stays fail-closed: until a complete strict bag resolves for the current
	// account and path, HubPagesActivation renders the original children.
	const manifest = hubBindings as unknown as HubAssemblyManifest;
	const liveAdapter = createHubLiveAdapter({
		api: browser.api,
		manifest,
		actorId: () => session.actor?.id,
		liveState: () => ({
			records: [source.home, source.snapshot, source.live],
			values: { pathname: page.url.pathname, now: source.now }
		})
	});
	let steps = $state<HubStepRegistry | null>(null);
	const activationDeps = $derived<HubAssemblyDeps | null>(
		steps === null ? null : { manifest, steps, adapter: liveAdapter }
	);
	// Local-only bindings read the records above, which land asynchronously;
	// the tick re-runs activation when they do instead of staying failed-closed.
	const liveTick = $derived((source.home?.granted ? 1 : 0) + (source.snapshot ? 1 : 0));
	onMount(() => {
		void session.refresh();
		void loadHubStepRegistry(manifest).then(({ steps: loaded }) => {
			steps = loaded;
		});
	});
</script>

{#if isPreviewRoute}
	{@render children()}
{:else}
	<HubShellHost pathname={page.url.pathname}>
		<HubPagesActivation
			pathname={page.url.pathname}
			actorId={session.actor?.id ?? null}
			deps={activationDeps}
			{liveTick}
		>
			{@render children()}
		</HubPagesActivation>
	</HubShellHost>
	{#if session.actor && docked}
		{#key session.actor.id}
			<HubAgentDock />
		{/key}
	{/if}
{/if}
