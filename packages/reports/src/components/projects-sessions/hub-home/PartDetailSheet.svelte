<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import { watchThumbnail } from '$reports/lib/projects-sessions/hub-home/nativeProjectCatalog';
	import type { Platform } from '$reports/lib/projects-sessions/hub-home/PlatformsFactory';
	import type { ProjectPart } from '$reports/lib/projects-sessions/hub-home/ProjectsFactory';
	import { publishedGroups } from '$reports/lib/projects-sessions/hub-home/pageContracts';
	import {
		currentPartEntry,
		formatPartRevision
	} from '$reports/lib/projects-sessions/hub-home/partHistory';
	import type { BuildBadgeData, CommitDiffData } from './commitBuild.types';
	import type { PartCommitInfo, PartHistoryData } from './partCommitBuild.types';
	import type { TestRunRow, TestStatusData } from './testRun.types';
	import DetailPanel from './DetailPanel.svelte';
	import ImageCard from './ImageCard.svelte';
	import PageSpeed from './PageSpeed.svelte';
	import PartContract from './PartContract.svelte';
	import PartDetailGroups from './PartDetailGroups.svelte';
	import PartDetailTabs from './PartDetailTabs.svelte';
	import PartHistory from './PartHistory.svelte';
	import PlatformBadges from './PlatformBadges.svelte';
	import SpotPicker from './SpotPicker.svelte';
	import StatusLabel from './StatusLabel.svelte';
	import PartDetailTests from './PartDetailTests.svelte';
	import type { TestBreakdownData } from './testBreakdown.types';
	import type { DesignMatchViewData } from './designMatch.types';
	import './PartDetailSheet.css';

	let {
		part,
		projectId,
		startingComment,
		allowedHosts,
		platforms = [],
		onPlatform,
		showGroups = false,
		returnFocusTo,
		commit = null,
		build = null,
		test = undefined,
		testRuns = undefined,
		onRunTests,
		onOpenRun,
		testBreakdown = null,
		designMatch = null,
		history = null,
		historyCount = null,
		loadPartHistory,
		loadPartDiff,
		onOpenCompare,
		onOpenPr,
		onOpenNearestMain,
		onClose,
		onBrowse,
		onOpenPart,
		onReview
	}: {
		part: ProjectPart;
		projectId?: string;
		startingComment?: boolean;
		allowedHosts?: readonly string[];
		platforms?: Platform[];
		onPlatform?: (id: string) => void;
		showGroups?: boolean;
		returnFocusTo?: HTMLElement;
		commit?: PartCommitInfo | null;
		build?: BuildBadgeData | null;
		test?: TestStatusData | null;
		testRuns?: readonly TestRunRow[];
		onRunTests?: () => void;
		onOpenRun?: (sha: string) => void;
		testBreakdown?: TestBreakdownData | null;
		designMatch?: DesignMatchViewData | null;
		history?: PartHistoryData | null;
		historyCount?: number | null;
		loadPartHistory?: (partId: string) => Promise<PartHistoryData | null>;
		loadPartDiff?: (
			partId: string,
			sha: string,
			fromSha?: string
		) => Promise<CommitDiffData | null>;
		onOpenCompare?: (partId: string) => void;
		onOpenPr?: (prNumber: number) => void;
		onOpenNearestMain?: (partId: string, sha: string) => void;
		onClose: () => void;
		onBrowse?: (page: string, tab: ProjectPart['category'], query?: string) => void;
		onOpenPart?: (id: string) => void;
		onReview?: () => void;
	} = $props();
	let body = $state<HTMLElement>();
	let preview = $state<string>();
	$effect(() => watchThumbnail(part, (value) => (preview = value)));
	const image = $derived(part.image ?? preview);
	let dialog = $state<HTMLDialogElement>();
	const kindLabel = $derived(
		part.category === 'Factories' ? 'Factory' : part.category.slice(0, -1)
	);
	const groups = $derived(showGroups && part.category === 'Pages' ? publishedGroups(part.id) : []);
	const revision = $derived(formatPartRevision(part));
	const historyEntries = $derived.by(() => {
		const entry = currentPartEntry(part);
		return entry ? [entry] : [];
	});
	const queued = $derived(part.work?.queued ?? 0);
	const running = $derived(part.work?.running ?? 0);
	const hasCommitBuild = $derived(Boolean(commit || build || history || loadPartHistory));
	$effect(() => {
		if (dialog && !dialog.open) dialog.showModal();
	});
	function close() {
		dialog?.close();
		onClose();
	}
</script>

<hx-dialog
	class="contract-sheet"
	data-part="PartDetailSheet"
	aria-label={part.title}
	bind:this={dialog}
	oncancel={close}
>
	<DetailPanel title={part.title} subtitle={part.id} kind="part" {returnFocusTo} onClose={close}>
		<hx-div class="pd-body" bind:this={body}>
			<hx-div class="pd-status">
				<hx-span class="pd-pill">{kindLabel}</hx-span>
				<StatusLabel state={part.status} />
				{#if queued}<hx-span class="pd-pill pd-warn">{queued} queued</hx-span>{/if}
				{#if running}<hx-span class="pd-pill pd-info">{running} running now</hx-span>{/if}
			</hx-div>
			{#if revision && !commit}<hx-p class="pd-rev">{revision}</hx-p>{/if}
			{#if part.summary}<hx-p>{part.summary}</hx-p>{/if}
			<PartDetailTabs
				partId={part.id}
				partLabel={part.title}
				{commit}
				{build}
				{history}
				{historyCount}
				{loadPartHistory}
				{loadPartDiff}
				{onOpenCompare}
				{onOpenPart}
				{onOpenPr}
				{onOpenNearestMain}
			>
				{#snippet overview()}
					<PartDetailTests
						{test}
						{testRuns}
						{testBreakdown}
						{designMatch}
						currentSha={commit?.commit.sha ?? null}
						{onRunTests}
						{onOpenRun}
					/>
					<PlatformBadges
						{platforms}
						choose={(id) => {
							close();
							onPlatform?.(id);
						}}
					/>
					{#if part.category !== 'Factories' && image}
						<ImageCard src={image} alt={'Picture of ' + part.title} />
					{/if}
					{#if part.category === 'Pages'}<PageSpeed measurements={part.pageSpeed} />{/if}
					<PartDetailGroups
						partId={part.id}
						{groups}
						{platforms}
						{queued}
						{running}
						onClose={close}
						{onBrowse}
					/>
					{#if part.category !== 'Pages' || part.contract || part.usedBy !== undefined}
						<PartContract
							contract={part.contract}
							factory={part.category === 'Factories'}
							usedBy={part.usedBy}
							openPart={onOpenPart}
						/>
					{/if}
					{#if !hasCommitBuild}
						<PartHistory entries={historyEntries} />
					{/if}
				{/snippet}
			</PartDetailTabs>
		</hx-div>
		{#snippet footer()}
			{#if projectId}{#key projectId}<SpotPicker
						{projectId}
						partId={part.id}
						{body}
						{allowedHosts}
						initial={startingComment}
					/>{/key}{/if}
			{#if onReview}
				<hx-button
					type="button"
					class="pd-primary"
					onclick={() => {
						close();
						onReview();
					}}>Open prototype</hx-button
				>
			{/if}
		{/snippet}
	</DetailPanel>
</hx-dialog>
