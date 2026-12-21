<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import { untrack, type Snippet } from 'svelte';
	import BuildBadge from './BuildBadge.svelte';
	import CommitBadge from './CommitBadge.svelte';
	import CommitDiffView from './CommitDiffView.svelte';
	import EmptyMessage from './EmptyMessage.svelte';
	import HistoryList from './HistoryList.svelte';
	import type { BuildBadgeData, CommitDiffData } from './commitBuild.types';
	import type { PartCommitInfo, PartHistoryData } from './partCommitBuild.types';
	import './PartDetailTabs.css';

	let {
		partId,
		commit = null,
		build = null,
		history = null,
		historyCount = null,
		initialTab = 'overview',
		initialDiff = null,
		loadPartHistory,
		loadPartDiff,
		onOpenCompare,
		onOpenPart,
		onOpenPr,
		onOpenNearestMain,
		overview
	}: {
		partId: string;
		partLabel?: string;
		commit?: PartCommitInfo | null;
		build?: BuildBadgeData | null;
		history?: PartHistoryData | null;
		historyCount?: number | null;
		initialTab?: 'overview' | 'history';
		initialDiff?: CommitDiffData | null;
		loadPartHistory?: (partId: string) => Promise<PartHistoryData | null>;
		loadPartDiff?: (partId: string, sha: string, fromSha?: string) => Promise<CommitDiffData | null>;
		onOpenCompare?: (partId: string) => void;
		onOpenPart?: (partId: string) => void;
		onOpenPr?: (prNumber: number) => void;
		onOpenNearestMain?: (partId: string, sha: string) => void;
		overview: Snippet;
	} = $props();

	let tab = $state<'overview' | 'history'>(untrack(() => initialTab));
	let fetchedHistory = $state.raw<PartHistoryData | null>();
	let historyLoading = $state(false);
	let historyError = $state<string | null>(null);
	let comparing = $state(false);
	let selectedShas = $state<string[]>([]);
	let activeDiff = $state.raw<CommitDiffData | null>(untrack(() => initialDiff));
	let diffLoading = $state(false);
	let diffError = $state<string | null>(null);
	$effect(() => {
		tab = initialTab;
		activeDiff = initialDiff;
		fetchedHistory = undefined;
		historyError = null;
		diffError = null;
		comparing = false;
		selectedShas = [];
	});
	const showTabs = $derived(
		Boolean(commit || build || history || historyCount != null || loadPartHistory || initialDiff)
	);
	const resolvedHistory = $derived(history ?? fetchedHistory ?? null);
	const countLabel = $derived(historyCount ?? resolvedHistory?.commits.length ?? null);
	const emptyHistoryText = $derived(
		loadPartHistory
			? 'No commits recorded yet.'
			: 'History is only available on a computer with the code.'
	);
	$effect(() => {
		if (tab !== 'history' || history || fetchedHistory !== undefined || !loadPartHistory) return;
		const id = partId;
		let active = true;
		historyLoading = true;
		historyError = null;
		loadPartHistory(id)
			.then((data) => {
				if (active) fetchedHistory = data;
			})
			.catch(() => {
				if (active) historyError = 'History unavailable right now.';
			})
			.finally(() => {
				if (active) historyLoading = false;
			});
		return () => {
			active = false;
		};
	});
	async function loadDiff(sha: string, fromSha?: string) {
		if (!loadPartDiff) {
			diffError = 'Commit diff is only available on a computer with the code.';
			return;
		}
		diffLoading = true;
		diffError = null;
		try {
			const result = await loadPartDiff(partId, sha, fromSha);
			if (!result) diffError = 'This commit could not be loaded.';
			else activeDiff = result;
		} catch {
			diffError = 'Could not load commit diff.';
		} finally {
			diffLoading = false;
		}
	}
	function openHistory() {
		tab = 'history';
		activeDiff = null;
		diffError = null;
	}
	function handlePick(sha: string) {
		const next = selectedShas.includes(sha)
			? selectedShas.filter((item) => item !== sha)
			: [...selectedShas, sha];
		selectedShas = next;
		if (next.length === 2) {
			const [fromSha, toSha] = next;
			comparing = false;
			selectedShas = [];
			void loadDiff(toSha, fromSha);
		}
	}
</script>

<hx-div class="pdt-wrap">
	{#if commit}
		<CommitBadge
			commit={commit.commit}
			stateInfo={commit.stateInfo}
			variant="full"
			onOpenHistory={openHistory}
			{onOpenPr}
		/>
	{/if}
	{#if showTabs}
		<hx-div class="pdt-tabs" role="tablist" aria-label="Part details">
			<hx-button
				type="button"
				role="tab"
				class="pdt-tab"
				aria-selected={tab === 'overview'}
				onclick={() => (tab = 'overview')}>Overview</hx-button
			>
			<hx-button
				type="button"
				role="tab"
				class="pdt-tab"
				aria-selected={tab === 'history'}
				onclick={openHistory}>History{countLabel != null ? ` · ${countLabel}` : ''}</hx-button
			>
		</hx-div>
	{/if}
	{#if tab === 'history' && showTabs}
		<hx-div class="pdt-panel" role="tabpanel" aria-label="History">
			{#if activeDiff}
				<CommitDiffView
					data={activeDiff}
					onOpenCommit={(sha) => void loadDiff(sha)}
					onComparePrevious={(fromSha, toSha) => void loadDiff(toSha, fromSha)}
					onBackToHistory={() => (activeDiff = null)}
					{onOpenPr}
					onOpenNearestMain={onOpenNearestMain
						? (sha) => onOpenNearestMain(partId, sha)
						: undefined}
				/>
			{:else if diffLoading}
				<EmptyMessage kind="loading" text="Loading commit…" />
			{:else if diffError}
				<EmptyMessage kind="error" text={diffError} retry={() => (diffError = null)} />
			{:else if historyLoading}
				<EmptyMessage kind="loading" text="Loading history…" />
			{:else if historyError}
				<EmptyMessage kind="error" text={historyError} />
			{:else}
				<HistoryList
					commits={resolvedHistory?.commits ?? []}
					currentSha={resolvedHistory?.currentSha ?? commit?.commit.sha ?? null}
					detachedNotice={resolvedHistory?.detachedNotice ?? null}
					nearestMainSha={resolvedHistory?.nearestMainSha ?? null}
					{comparing}
					{selectedShas}
					emptyText={emptyHistoryText}
					onStartCompare={() => {
						comparing = true;
						selectedShas = [];
					}}
					onCancelCompare={() => {
						comparing = false;
						selectedShas = [];
					}}
					onSelectCommit={handlePick}
					onOpenCommit={(sha) => void loadDiff(sha)}
					onOpenNearestMain={onOpenNearestMain
						? (sha) => onOpenNearestMain(partId, sha)
						: undefined}
				/>
			{/if}
		</hx-div>
	{:else}
		<hx-div class="pdt-panel" role="tabpanel" aria-label="Overview">
			{#if build}
				<BuildBadge data={build} variant="card" {onOpenCompare} {onOpenPart} {onOpenPr} />
			{/if}
			{@render overview()}
		</hx-div>
	{/if}
</hx-div>
