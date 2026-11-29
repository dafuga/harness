<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<!-- @harness-uid u_ycw5bstr23 -->
<script lang="ts">
	import { tick } from 'svelte';
	import { compareOverviewMachines } from '$reports/lib/projects-sessions/project-overview/projectOverviewItems';
	import { waitAge } from '$reports/lib/projects-sessions/hub-home/waitAge';
	import { boardComputer, boardQuota, boardSessions } from './hubHomeBoardView';
	import { boardComputerName } from './hubHomeBoardText';
	import { quotaReset, warningFor, warningLabel } from './hubHomePresentation';
	import { shortNames } from './hubQuotaPills';
	import HubHomeComputerDetail from './HubHomeComputerDetail.svelte';
	import type { HomeView, OpenHomeSection } from './hubHomeView.types';
	import type {
		HomeComputer,
		HomeLiveOverview
	} from '$reports/lib/projects-sessions/hub-home/homeLive.types';

	let {
		view,
		live,
		open,
		showColumn
	}: {
		view: HomeView;
		live?: HomeLiveOverview;
		open: OpenHomeSection;
		showColumn: (column: 'progress' | 'blocked') => void;
	} = $props();
	/** An older Mac sends no live overview; its Tracker reading still counts and lists computers. */
	const read = $derived(view.overview?.status === 'ready' ? view.overview : null);
	const sessions = $derived(
		live ? boardSessions(live) : read && { total: read.liveSessions, detail: 'From your Tracker' }
	);
	const oldest = $derived(view.openAsks.map((ask) => ask.since).sort()[0]);
	const machines: HomeComputer[] = $derived(
		(live?.machines ?? read?.machines ?? []).slice().sort(compareOverviewMachines)
	);
	const quota = $derived(view.quota?.length ? boardQuota(view.quota, view.now) : []);
	let chosen = $state<string>();
	let trigger: HTMLElement | undefined;
	const selected = $derived(machines.find((machine) => machine.name === chosen));
	function close() {
		const target = trigger;
		chosen = undefined;
		void tick().then(() => target?.focus());
	}
</script>

<hx-section class="hb-strip" aria-label="Overall numbers">
	<hx-button type="button" class="hb-stat" onclick={() => showColumn('progress')}>
		<hx-span class="hb-label"><hx-span class="hb-wide">Sessions running</hx-span></hx-span>
		<hx-strong class="hb-number">{sessions ? sessions.total : '–'}</hx-strong>
		<hx-span class="hb-sub hb-wide">{sessions ? sessions.detail : 'No computer answered'}</hx-span>
		<hx-span class="hb-sub hb-narrow">Sessions</hx-span>
	</hx-button>
	<hx-button
		type="button"
		class="hb-stat hb-stat-needs"
		data-needs={view.openAsks.length > 0 || undefined}
		onclick={() => showColumn('blocked')}
	>
		<hx-span class="hb-label"><hx-span class="hb-wide">Needs you</hx-span></hx-span>
		<hx-strong class="hb-number">{view.openAsks.length}</hx-strong>
		<hx-span class="hb-sub hb-wide"
			>{oldest ? `Oldest waiting ${waitAge(oldest, view.now)}` : 'Nothing waiting'}</hx-span
		>
		<hx-span class="hb-sub hb-narrow">Need you</hx-span>
	</hx-button>
	<hx-div class="hb-panel hb-computers">
		<hx-span class="hb-label hb-wide">Computers</hx-span>
		{#if machines.length}
			<hx-ul class="hb-meters" aria-label="Computers">
				{#each machines as machine (machine.name)}
					{@const state = boardComputer(machine, live)}
					{@const reason =
						machine.status === 'busy' || machine.status === 'overloaded'
							? machine.reasons?.[0]
							: undefined}
					<hx-li>
						<hx-button
							type="button"
							class="hb-meter hb-computer"
							data-state={state.status}
							aria-haspopup="dialog"
							onclick={(event) => {
								trigger = event.currentTarget;
								chosen = machine.name;
							}}
						>
							<hx-span class="hb-meter-head">
								<hx-span class="hb-mark" aria-hidden="true"></hx-span>
								<hx-strong>{boardComputerName(state.name)}</hx-strong>
								<hx-span class="hb-word hb-wide">{state.word}</hx-span>
							</hx-span>
							<hx-span class="hb-bar hb-wide" aria-hidden="true"
								><hx-span style:width={`${Math.min(state.load ?? 0, 100)}%`}></hx-span></hx-span
							>
							<hx-span class="hb-sub hb-wide">{state.detail}</hx-span>
							<hx-span class="hb-sub hb-narrow">{state.short}</hx-span>
							{#if reason}<hx-span class="hb-sub hb-computer-reason">{reason}</hx-span>{/if}
						</hx-button>
					</hx-li>
				{/each}
			</hx-ul>
		{:else}<hx-p class="hb-sub">Computers appear when a linked Mac answers.</hx-p>{/if}
	</hx-div>
	<hx-button
		type="button"
		class="hb-panel hb-quota"
		aria-haspopup="dialog"
		aria-label="Quota details"
		onclick={() => open('quota')}
	>
		<hx-span class="hb-label hb-wide">Quota</hx-span>
		<hx-span class="hb-meters">
			{#each quota as { provider, limit } (provider)}
				{@const name = shortNames[provider]}
				{@const word = limit && warningFor(limit.left) ? warningLabel(limit) : null}
				<hx-span class="hb-meter" data-low={(limit && limit.left <= 20) || undefined}>
					<hx-span class="hb-meter-head hb-wide"
						><hx-strong>{name}</hx-strong>
						<hx-span>{limit?.label.toLowerCase()}</hx-span></hx-span
					>
					<hx-strong class="hb-number hb-narrow">{limit ? `${limit.left}%` : '–'}</hx-strong>
					{#if limit}
						<hx-span class="hb-bar hb-wide" aria-hidden="true"
							><hx-span style:width={`${limit.left}%`}></hx-span></hx-span
						>
						<hx-span class="hb-sub hb-wide"
							>{word ? `${word} · ` : ''}{limit.left}% left · {quotaReset(
								limit.resetsAt,
								view.now
							)}</hx-span
						>
						<hx-span class="hb-sub hb-narrow">{name} {word?.toLowerCase() ?? 'left'}</hx-span>
					{:else}
						<hx-span class="hb-sub hb-wide">{name} usage unknown</hx-span>
						<hx-span class="hb-sub hb-narrow">{name} unknown</hx-span>
					{/if}
				</hx-span>
			{:else}
				<hx-span class="hb-sub">{view.quota === null ? 'Reading usage…' : 'No readings'}</hx-span>
			{/each}
		</hx-span>
	</hx-button>
</hx-section>
{#if selected}<HubHomeComputerDetail machine={selected} {close} />{/if}
