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
	import { shortLine } from './hubQuotaWindows';
	import HubHomeComputerDetail from './HubHomeComputerDetail.svelte';
	import ListRow from './ListRow.svelte';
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
		showColumn: (column: 'progress' | 'needs') => void;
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

<!-- A narrow quota column wraps only after a comma or a dot, never inside "91% left". -->
{#snippet phrases(line: string)}
	{#each line.split(/(?<=[,·]) /) as phrase, index (index)}{index ? ' ' : ''}<hx-span
			class="hb-phrase">{phrase}</hx-span
		>{/each}
{/snippet}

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
		onclick={() => showColumn('needs')}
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
					{@const state = boardComputer(machine)}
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
							<hx-span class="hb-meter-head" title={state.name}>
								<ListRow
									inline
									title={boardComputerName(state.name) ?? state.name}
									quietLine={state.word}
								/>
								{#if state.activity}
									<hx-span class="hb-sub hb-computer-work">{state.activity}</hx-span>
								{/if}
							</hx-span>
							{@render resource('CPU', state.cpu)}
							{@render resource('RAM', state.ram)}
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
			{#each quota as { provider, main, short } (provider)}
				{@const name = shortNames[provider]}
				{@const word = main && warningFor(main.left) ? warningLabel(main) : null}
				<hx-span class="hb-meter" data-low={(main && main.left <= 20) || undefined}>
					<hx-span class="hb-meter-head"
						><hx-strong>{name}</hx-strong>
						<hx-span>{main?.label}</hx-span></hx-span
					>
					{#if main}
						<hx-span class="hb-bar" aria-hidden="true"
							><hx-span style:width={`${main.left}%`}></hx-span></hx-span
						>
						<hx-span class="hb-sub"
							>{@render phrases(
								`${word ? `${word} · ` : ''}${main.left}% left · ${quotaReset(main.resetsAt, view.now, true)}`
							)}</hx-span
						>
					{:else}
						<hx-span class="hb-sub"
							>{name} {short ? 'weekly usage unknown' : 'usage unknown'}</hx-span
						>
					{/if}
					{#if short}
						<hx-span class="hb-sub hb-short" data-level={warningFor(short.left) ?? undefined}
							>{@render phrases(shortLine(short, view.now))}</hx-span
						>
					{/if}
				</hx-span>
			{:else}
				<hx-span class="hb-sub">{view.quota === null ? 'Reading usage…' : 'No readings'}</hx-span>
			{/each}
		</hx-span>
	</hx-button>
</hx-section>
{#if selected}<HubHomeComputerDetail machine={selected} {close} />{/if}

{#snippet resource(label: string, reading: { value: string; filled: number } | null)}
	<hx-span class="hb-computer-resource">
		<hx-span class="hb-computer-reading">
			<hx-strong>{label}</hx-strong>
			<hx-span class="hb-sub">{reading?.value ?? 'Not reported'}</hx-span>
		</hx-span>
		<hx-span class="hb-bar" aria-hidden="true">
			<hx-span style:width={`${reading?.filled ?? 0}%`}></hx-span>
		</hx-span>
	</hx-span>
{/snippet}

<style>
	.hb-computer :global(.li),
	.hb-computer :global(.t) {
		display: flex;
		align-items: center;
		min-width: 0;
		gap: inherit;
		padding: 0;
		border: none;
	}
	.hb-computer[data-state='ok'] :global(.sub) {
		color: var(--hx-color-success);
	}
	.hb-computer:is([data-state='busy'], [data-state='overloaded']) :global(.sub) {
		color: var(--home-accent);
	}
	.hb-computer[data-state='offline'] :global(.sub) {
		color: var(--hx-color-error);
	}
</style>
