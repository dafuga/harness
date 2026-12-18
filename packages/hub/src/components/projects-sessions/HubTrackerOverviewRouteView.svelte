<!-- @harness-tier organism -->
<!-- @harness-atoms ../../../../reports/src/components/shared-primitives/atoms -->
<script lang="ts">
	import ProjectOverview from '$shared/projects-sessions/project-overview/ProjectOverview.svelte';
	import Notice from '$shared/explorer-ui/explorer-kit/Notice.svelte';
	import DeliveredFeatures from './DeliveredFeatures.svelte';
	import HubFrame from '../shared-primitives/HubFrame.svelte';
	import LoginPanel from '../accounts-access/login-panel/LoginPanel.svelte';
	import { browserContext } from '../../utils/development-tooling/browserContext';
	import { readOverview, watchWhileVisible } from '../../routes/tracker-overview/overviewClient';
	import type { OverviewOutcome } from '../../routes/tracker-overview/overviewClient.types';

	let { project }: { project?: string } = $props();
	const { session } = browserContext();
	const actor = $derived(session.actor?.id ?? null);
	let outcome = $state<OverviewOutcome | null>(null);
	let asked = 0;
	let controller: AbortController | undefined;

	async function read(id: string) {
		const turn = ++asked;
		controller?.abort();
		controller = new AbortController();
		const value = await readOverview(fetch, controller.signal);
		if (turn === asked && id === actor) outcome = value;
	}

	async function refresh() {
		const before = actor;
		await session.check();
		if (before && actor === before) await read(before);
	}

	$effect(() => {
		const id = actor;
		outcome = null;
		if (!id) return;
		void read(id);
		const stop = watchWhileVisible(() => void refresh());
		return () => {
			asked++;
			controller?.abort();
			stop();
		};
	});
</script>

<HubFrame>
	{#if !session.actor}
		<LoginPanel reason="Sign in with Google to see the Project Overview." />
	{:else if outcome?.kind === 'denied'}
		<Notice as="div" className="po-notice" role="alert"
			>This account cannot read the Project Overview.</Notice
		>
	{:else if outcome?.kind === 'failed'}
		<Notice as="div" className="po-notice" role="alert"
			>The Project Overview could not be read. It is read again while this page is open.</Notice
		>
	{:else}
		<ProjectOverview
			snapshot={outcome?.kind === 'owner' ? outcome.snapshot : null}
			{project}
			standalone={false}
		>
			{#snippet deliveries()}
				{#if outcome?.kind === 'owner' && project}
					{#key project}<DeliveredFeatures {project} />{/key}
				{/if}
			{/snippet}
		</ProjectOverview>
	{/if}
</HubFrame>
