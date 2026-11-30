<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<!-- @harness-uid u_vs2bxxn7ix -->
<script lang="ts">
	import { getContext, onMount, setContext, untrack, type Snippet } from 'svelte';
	import HubLoginIndicator from '$reports/components/projects-sessions/hub-home/HubLoginIndicator.svelte';
	import { provideHomeDeviceLogin } from '$reports/components/projects-sessions/hub-home/hubHomeDeviceLoginContext';
	import HubDock from '$reports/components/projects-sessions/hub-home/HubDock.svelte';
	import { provideHomeCosChat } from '$reports/components/projects-sessions/hub-home/hubHomeChatContext.svelte';
	import { hubSpecDocumentKey } from '$reports/components/projects-sessions/hub-home/hubSpecDocument';
	import { listedHomeSnapshot } from '$reports/lib/projects-sessions/hub-home/homeDirectAgents';
	import '../../lib/styles/native-home.css';
	import {
		nativeAccountContext,
		type Environment,
		type NativeAccountContext
	} from '../../models/development-tooling/Environment.types';
	import {
		createNativeHomeStore,
		provideNativeHome
	} from '../../lib/stores/projects-sessions/nativeHome.svelte';
	import { nativeHomeReader } from '../../lib/development-tooling/tracker-inbox/nativeHomeReader';

	let { environment, children }: { environment: Environment; children: Snippet } = $props();

	// The layout makes one shell per signed-in account, and its runtime never changes.
	const runtime = untrack(() => environment);
	const reader = nativeHomeReader(runtime);
	const account = getContext<NativeAccountContext>(nativeAccountContext);
	const accountId = runtime.kind === 'web' ? undefined : () => account?.accountId;
	const source = provideNativeHome(createNativeHomeStore(() => reader, accountId));
	// An answer given on Home and in the dock is the same answer.
	provideHomeCosChat(
		() => void source.sync(),
		() => runtime.trackerHome?.outgoing ?? runtime.bridge?.homeOutgoing
	);
	setContext(hubSpecDocumentKey, source.loadDocument);
	provideHomeDeviceLogin(source.startDeviceLogin, source.openDeviceLogin);
	const agents = $derived(source.home ? listedHomeSnapshot(source.home) : null);

	onMount(() => {
		if (runtime.kind === 'web') return;
		const stop = source.start();
		// A phone that has just reached its computer reads it at once.
		const off = runtime.phone?.onStatus(() => void source.sync());
		return () => {
			off?.();
			stop();
		};
	});
</script>

<HubLoginIndicator live={source.home?.liveOverview} />
{@render children()}
{#if agents}
	<hx-div class="home-scheme">
		<hx-div class="hd-band" aria-hidden="true"></hx-div>
	</hx-div>
	<HubDock
		source={agents}
		now={source.now}
		send={source.send}
		receipt={source.receipt}
		followScheme={source.onSchemePage}
	/>
{/if}
