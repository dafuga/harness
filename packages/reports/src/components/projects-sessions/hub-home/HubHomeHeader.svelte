<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<!-- @harness-uid u_pkjntjini6 -->
<script lang="ts">
	import { resolve } from '$app/paths';
	import { tick, type Snippet } from 'svelte';
	import Notice from '$reports/components/explorer-ui/explorer-kit/Notice.svelte';
	import { liveSystemNotice } from './hubHomeLive';
	import BrandMark from '$reports/components/BrandMark.svelte';
	import Pill from '$reports/components/explorer-ui/explorer-kit/Pill.svelte';
	import { count, homeHeadline, summaryLine } from './hubHomePresentation';
	import { compareOverviewMachines } from '../../../lib/projects-sessions/project-overview/projectOverviewItems';
	import type {
		HomeComputer,
		HomeLiveOverview
	} from '../../../lib/projects-sessions/hub-home/homeLive.types';
	import HubHomeComputerDetail from './HubHomeComputerDetail.svelte';
	import HubHomeQuotaPills from './HubHomeQuotaPills.svelte';
	import HubHomePreference from './HubHomePreference.svelte';
	import HubHomeBoardNav from './HubHomeBoardNav.svelte';
	import HubHomeScopeSwitch from './HubHomeScopeSwitch.svelte';
	import type { RealtimeState } from '$reports/lib/projects-sessions/realtime/realtime.types';
	import type { HomeScope, HomeView, OpenHomeSection } from './hubHomeView.types';
	let {
		view,
		localOverview,
		link,
		accountName = '',
		freshness,
		accountMenu,
		needsHref = resolve('/') + '?view=needs-you',
		needsOnly = false,
		notifications,
		board = false,
		scope = 'both',
		onScope,
		open
	}: {
		view: HomeView;
		localOverview?: HomeLiveOverview;
		link: RealtimeState | null;
		accountName?: string;
		freshness?: string;
		accountMenu?: Snippet;
		needsHref?: string;
		needsOnly?: boolean;
		notifications?: Snippet;
		/** The board draws its own numbers and computers, so the heading is left out. */
		board?: boolean;
		scope?: HomeScope;
		onScope?: (scope: HomeScope) => void;
		open?: OpenHomeSection;
	} = $props();
	const liveSessions = $derived(view.overview?.status === 'ready' ? view.overview.liveSessions : 0);
	const live = $derived(localOverview ?? view.computers?.snapshot?.liveOverview);
	const activeAgents = $derived(live?.hiddenRuns ? null : live?.runningAgentCount);
	const machines: HomeComputer[] = $derived(
		(live?.machines ?? (view.overview?.status === 'ready' ? view.overview.machines : []))
			.slice()
			.sort(compareOverviewMachines)
	);
	const offline = $derived(
		machines.filter((machine) => machine.status === 'offline').map((machine) => machine.name)
	);
	const systemNotice = $derived(liveSystemNotice(view.computers));
	let accountOpen = $state(false);
	let chosenComputer = $state<string>();
	let computerTrigger: HTMLButtonElement | undefined;
	const selected = $derived(machines.find(({ name }) => name === chosenComputer));
	function closeComputer() {
		const trigger = computerTrigger;
		chosenComputer = undefined;
		computerTrigger = undefined;
		void tick().then(() => trigger?.focus());
	}
</script>

<hx-header class="hh-topbar">
	<hx-a class="hh-brand" href={resolve('/')} aria-label="Harness">
		<hx-span class="hh-brand-mark"><BrandMark size={22} /></hx-span>
	</hx-a>
	<hx-span class="hh-crumb">{needsOnly ? 'Needs you' : 'Home'}</hx-span>
	{#if onScope}<hx-div class="hh-scope"><HubHomeScopeSwitch {scope} {onScope} /></hx-div>{/if}
	{#if board && open}<HubHomeBoardNav {open} />{/if}
	{#if needsHref && !board}
		<!-- Both renderers supply the same query on their home route. -->
		<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
		<hx-a class="po-action hh-inbox-link" href={needsOnly ? resolve('/') : needsHref}>
			{needsOnly ? 'Home' : 'Needs you'}
		</hx-a>
	{/if}
	<hx-div class="hh-account">
		{#if freshness !== undefined}<hx-span
				class="hh-freshness"
				role="status"
				aria-label="Home data freshness">{freshness}</hx-span
			>{/if}
		<hx-button
			type="button"
			class="hh-account-trigger"
			aria-label="Account"
			aria-expanded={accountOpen}
			onclick={() => (accountOpen = !accountOpen)}
		>
			<hx-span class="hh-avatar hh-avatar-me" aria-hidden="true"
				>{accountName.slice(0, 1).toUpperCase()}</hx-span
			>
			<hx-span class="hh-account-name">{accountName}</hx-span>
		</hx-button>
		{#if accountOpen}<hx-div class="hh-account-menu account">
				{@render accountMenu?.()}
			</hx-div>{/if}
	</hx-div>
</hx-header>
{#if (!board && offline.length) || systemNotice || link === 'reconnecting'}
	<hx-div class="po-page hh-page hh-system-alert">
		<Notice as="div" className="po-notice" role="status" label="System alerts">
			{#if !board && offline.length}<hx-p>Offline: {offline.join(', ')}</hx-p>{/if}
			{#if systemNotice}<hx-p>{systemNotice}</hx-p>{/if}
			{#if link === 'reconnecting'}<hx-p role="status" aria-label="Updates" data-state={link}
					>Reconnecting</hx-p
				>{/if}
		</Notice>
	</hx-div>
{/if}
{#if board}
	{#if view.providerPreference || (view.owner && notifications)}
		<hx-div class="po-page hh-page hb-header-extras">
			<HubHomePreference preference={view.providerPreference} now={view.now} />
			{#if view.owner}{@render notifications?.()}{/if}
		</hx-div>
	{/if}
{:else}
	<hx-header class="po-page hh-page hh-heading">
		<hx-div class="po-head hh-head">
			{#if !needsOnly}<hx-p class="po-kicker">Home</hx-p>{/if}
			<hx-h1 class="po-title" id="hh-title"
				>{needsOnly
					? 'Needs you'
					: view.agents === null
						? 'Loading your home…'
						: view.trackerConnected
							? homeHeadline(view.agents, liveSessions, view.openAsks.length, activeAgents)
							: view.needsMac
								? 'Connect your Mac'
								: view.linkedComputers
									? 'Your Mac is offline'
									: 'Your workspace'}</hx-h1
			>
			{#if !needsOnly}<hx-p class="po-totals" role="status"
					>{view.agents === null
						? 'Reading agents, plans, schedules and projects'
						: view.needsMac
							? 'Open Harness on your Mac and sign in with the same Google account.'
							: view.trackerConnected
								? summaryLine(view.work, view.schedule?.length ?? 0)
								: view.linkedComputers
									? 'Open Harness on a linked Mac and its running sessions appear here.'
									: view.native
										? 'Tracker activity could not be read on this Mac.'
										: view.owner
											? 'Check Tracker on your Mac to resume sharing your work.'
											: 'Your shared projects and activity appear here when available.'}</hx-p
				>{/if}
			{#if machines.length}
				<hx-ul class="po-machines" aria-label="Computers">
					{#each machines as machine (machine.name)}
						{@const reason =
							machine.status === 'busy' || machine.status === 'overloaded'
								? machine.reasons?.[0]
								: undefined}
						<Pill
							as="li"
							tone={machine.utilization
								? 'po-machine hh-computer-pill hh-machine-with-usage'
								: 'po-machine hh-computer-pill'}
							state={machine.status}
						>
							<hx-button
								type="button"
								class="hh-computer-trigger"
								aria-haspopup="dialog"
								title={machine.reasons?.join(' · ') || undefined}
								onclick={(event) => {
									computerTrigger = event.currentTarget;
									chosenComputer = machine.name;
								}}
							>
								<hx-span class="po-machine-mark" aria-hidden="true"></hx-span>
								{machine.name}
								{#if machine.agentCount !== undefined}
									<hx-span>· {count(machine.agentCount, 'agent')}</hx-span>
								{:else if machine.remoteRuns && machine.status !== 'offline'}
									<hx-span>· {count(machine.remoteRuns, 'remote run')}</hx-span>
								{:else}
									<hx-span>· Agents unavailable</hx-span>
								{/if}
								<hx-span class="po-machine-status">· {machine.status}</hx-span>
								{#if reason}<hx-span class="hh-computer-reason">· {reason}</hx-span>{/if}
								{#if machine.utilization}
									<hx-span class="po-machine-utilization">
										CPU {machine.utilization.actual.cpu === null
											? 'unknown'
											: `${machine.utilization.actual.cpu}%`} / {machine.utilization.target.cpu}% ·
										RAM {machine.utilization.actual.ram}% / {machine.utilization.target.ram}% target
									</hx-span>
								{/if}
							</hx-button>
						</Pill>
					{/each}
				</hx-ul>
			{/if}
			<HubHomePreference preference={view.providerPreference} now={view.now} />
			{#if view.quota?.length}<HubHomeQuotaPills subscriptions={view.quota} now={view.now} />{/if}
			{#if view.owner}{@render notifications?.()}{/if}
		</hx-div>
	</hx-header>
{/if}
{#if selected}<HubHomeComputerDetail machine={selected} close={closeComputer} />{/if}
