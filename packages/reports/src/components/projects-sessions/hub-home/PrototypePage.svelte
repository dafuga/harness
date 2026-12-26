<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script module lang="ts">
	/** @pure Whether the saved-picture canvas shows: always for a generic part or while comparing, and for a Hub page only on the initial page when no live render is supplied. */
	export function prototypeCanvasVisible(
		isHubPage: boolean,
		comparing: boolean,
		currentPageId: string | undefined,
		initialPageId: string | undefined
	): boolean {
		return !isHubPage || comparing || !currentPageId || currentPageId === initialPageId;
	}
</script>
<script lang="ts">
	import { onMount, untrack, getContext, type Snippet } from 'svelte';
	import { comparisonAccess, usePreview, pageFetch } from '$reports/lib/projects-sessions/hub-home/nativeProjectPreview';
	import { attachImportSessionSender } from '$reports/lib/projects-sessions/hub-home/prototypeSessionComment';
	import type { CompareLastUsedStore } from '$reports/lib/projects-sessions/hub-home/CompareFactory.types';
	import { readLastComparison, recordLastComparison } from '$reports/lib/projects-sessions/hub-home/CompareFactory';
	import type { Review, ReviewReader, PrototypeRevisionRequest, ReviewTarget, Selection } from '$reports/lib/projects-sessions/hub-home/prototypeReview.types';
	import { formatPartRevision } from '$reports/lib/projects-sessions/hub-home/partHistory';
	import { hubPageIdFor, hubPageOptions } from '$reports/lib/projects-sessions/hub-home/pageContracts';
	import { PrototypesFactory } from '$reports/lib/projects-sessions/hub-home/PrototypesFactory';
	import { PrototypePageReview } from './prototypePageReview.svelte';
	import type { PreviewMotion } from './AppWindow.types';
	import CommentList from './CommentList.svelte';
	import ComparePreview from './ComparePreview.svelte';
	import EmptyMessage from './EmptyMessage.svelte';
	import HarnessIcon from '../../explorer-ui/HarnessIcon.svelte';
	import Select from '../../shared-primitives/Select.svelte';
	import PartInspectorSheet from './PartInspectorSheet.svelte';
	import PreviewMetaStrip from './PreviewMetaStrip.svelte';
	import PreviewPlatformFrame from './PreviewPlatformFrame.svelte';
	import PreviewTopBar from './PreviewTopBar.svelte';
	import PrototypeCanvas, { createImageSelector } from './PrototypeCanvas.svelte';
	import PrototypeHistory from './PrototypeHistory.svelte';
	import { platformEffectiveScreenSize, screenSizeForWidth } from './previewPlatform';
	import { loadPreviewBuilt, type PreviewBuiltSummary } from './previewBuiltRead';
	import { loadPreviewPlatforms } from './previewPageReads';
	import type { PreviewHeaderProps, PreviewPlatformOption, PreviewPlatformScreenSize } from './previewHeader.types';
	import '$reports/lib/styles/hub-home/opus-home.css';
	import './PrototypePage.css';

	let size = $state<PreviewPlatformScreenSize>('auto');
	let viewportWidth = $state(typeof window !== 'undefined' ? window.innerWidth : 1440);
	let labelsOn = $state(false);
	let platformMenuOpen = $state(false);
	let localPlatformId = $state<string | null>(null);
	let stored = $state.raw<CompareLastUsedStore>({});
	let comparing = $state(false);
	let comments = $state(false);
	let chosen = $state.raw<Review['images'][number]>();
	let dialog: HTMLDialogElement;

	let {
		selection, read, close, prototypeSlug, nativeRequest, allowedHosts,
		platforms, selectedPlatformId, partPlacements, inspectedPart, commit, commitState, build, buildProgress, test,
		pageName, pageFactory, urlHost, endpoints, commitLine, buildLine,
		onPlatformChange, onPartTap, onCloseInspector, onOpenPartHistory, onGoToPartPage, onComparePage,
		livePages
	}: PreviewHeaderProps & {
		prototypeSlug?: string; nativeRequest?: PrototypeRevisionRequest;
		allowedHosts?: readonly string[]; selection: Selection; read: ReviewReader; close: () => void;
		livePages?: Partial<Record<string, Snippet>>;
	} = $props();

	const bridges = usePreview();
	const browserRead = pageFetch('prototype');
	const prototypes = new PrototypesFactory(browserRead);
	let loadedBuilt = $state<PreviewBuiltSummary | null>(null);
	let loadedPlatforms = $state<readonly PreviewPlatformOption[]>([]);
	const resolvedPlatforms = $derived(platforms?.length ? platforms : loadedPlatforms);
	$effect(() => {
		const slug = prototypeSlug ?? selection.projectId.toLowerCase();
		const access = bridges() ? comparisonAccess(bridges(), slug, slug, nativeRequest) : { fetcher: browserRead };
		let active = true;
		if (!platforms?.length && access.fetcher) {
			void loadPreviewPlatforms(slug, access.fetcher).then((items) => { if (active) loadedPlatforms = items; });
		}
		if ((!commit || !buildProgress || !test) && browserRead) {
			void loadPreviewBuilt(slug, pageName || selection.part, browserRead).then((summary) => { if (active) loadedBuilt = summary; });
		}
		return () => { active = false; };
	});
	const viewer = new PrototypePageReview(async () =>
		attachImportSessionSender(await read(selection), {
			slug: prototypeSlug,
			access: () => bridges() || nativeRequest ? comparisonAccess(bridges(), prototypeSlug!, prototypeSlug, nativeRequest) : { fetcher: browserRead, nativeRequest: undefined },
			host: allowedHosts?.[0]
		})
	);
	const activePlatformId = $derived(selectedPlatformId !== undefined ? selectedPlatformId : localPlatformId);
	const activePlatform = $derived(resolvedPlatforms.find((item) => item.id === activePlatformId && !item.disabled) ?? null);
	const effectiveSize = $derived<'desktop' | 'tablet' | 'phone'>(platformEffectiveScreenSize(size === 'auto' ? screenSizeForWidth(viewportWidth) : size, activePlatform?.id) as 'desktop' | 'tablet' | 'phone');
	const initialPageId = untrack(() => hubPageIdFor(pageName || selection.part));
	let currentPageId = $state<string | undefined>(initialPageId);
	const isHubPage = initialPageId !== undefined;
	const currentPage = $derived(hubPageOptions.find((option) => option.id === currentPageId) ?? null);
	const displayTitle = $derived(isHubPage ? (currentPage?.label ?? 'Home') : selection.part);
	const subtitle = $derived(isHubPage ? 'Every Hub page from one set of parts' : (formatPartRevision(selection) ?? selection.version));
	const liveSnippet = $derived(isHubPage && currentPageId ? livePages?.[currentPageId] : undefined);
	const previewPage = getContext<((page: string | null) => void) | undefined>('harness:preview-page');
	$effect.pre(() => {
		if (!previewPage || !liveSnippet || !currentPageId || comparing) return;
		previewPage(currentPageId);
		return () => previewPage(null);
	});
	const pageMotion = $derived(isHubPage && currentPageId ? { page: currentPageId } : undefined);
	function switchPage(next: string) {
		if (viewer.sending || !hubPageOptions.some((option) => option.id === next)) return;
		currentPageId = next; viewer.target = undefined; viewer.replying = undefined; viewer.notice = ''; viewer.clearComparison();
	}
	const selectImage = createImageSelector();
	const images = $derived(viewer.review?.images ?? []);
	const sharedVersion = $derived(images.every((image) => image.state === selection.version));
	const selected = $derived(selectImage(images, chosen));

	function change(next: number) {
		if (!viewer.sending && next !== images.indexOf(selected)) {
			chosen = images[next]; viewer.target = undefined; viewer.replying = undefined; viewer.clearComparison();
		}
	}
	function pick(next?: ReviewTarget, threadId?: string) {
		if (viewer.sending) return;
		const image = next && images.find((row) => row.sha256 === next.imageSha256 && row.state === next.state && row.viewport === next.viewport);
		if (next && !image) return;
		if (image) chosen = image;
		viewer.replying = threadId; viewer.target = next; comments = true; viewer.notice = ''; viewer.clearComparison();
	}
	onMount(() => { dialog.showModal(); void viewer.refresh(); });
</script>

<svelte:window bind:innerWidth={viewportWidth} />

<hx-dialog class="prototype" bind:this={dialog} aria-label={displayTitle} onclose={close}>
	<hx-div class="proto-shell" data-part="PrototypePage" data-harness-component="prototype-page">
		<hx-div class="proto-chrome">
			<PreviewTopBar partName="PrototypePage" title={displayTitle} {subtitle} projectName={selection.part} backLabel="Back" onBack={() => dialog.close()} pages={isHubPage ? hubPageOptions : []} currentPageId={currentPage?.id} pageMenuLabel="Hub page" pageSwitchDisabled={viewer.sending} onSelectPage={switchPage} showControls={Boolean(viewer.review)} platforms={resolvedPlatforms} selectedPlatformId={activePlatform?.id ?? null} screenSize={size} {platformMenuOpen} {labelsOn} onTogglePlatformMenu={(next) => (platformMenuOpen = next)} onSelectPlatform={(next) => { localPlatformId = next; onPlatformChange?.(next); }} onSelectScreenSize={(next) => (size = next)} onToggleLabels={(next) => (labelsOn = next)} showCompare={Boolean(viewer.review)} {comparing} onToggleCompare={() => { comparing = !comparing; viewer.clearComparison(); }} showComments={Boolean(viewer.review)} commentsOpen={comments} commentCount={viewer.review?.messages.length ?? 0} onToggleComments={() => (comments = !comments)}>
				{#snippet extraActions()}
					{#if images.length > 1}
						<hx-span class="toggle sizes">
							<HarnessIcon name="platforms" size={20} />
							<Select label="Image viewport" title="Image viewport" value={String(images.indexOf(selected))} onchange={(event) => change(event.currentTarget.selectedIndex)}>
								{#each images as image, index}<hx-option value={String(index)}>{sharedVersion ? image.viewport : image.state + ' · ' + image.viewport}</hx-option>{/each}
							</Select>
						</hx-span>
					{/if}
				{/snippet}
			</PreviewTopBar>
			{#if viewer.review}<PreviewMetaStrip subject={isHubPage ? displayTitle : pageName || selection.part} platformName={activePlatform?.name ?? null} commit={commit ?? loadedBuilt?.commit} commitState={commitState ?? loadedBuilt?.commitState} build={build ?? loadedBuilt?.build} buildProgress={buildProgress ?? loadedBuilt?.buildProgress} test={test ?? loadedBuilt?.test} {commitLine} {buildLine} showCompare={!comparing} {onComparePage} />{/if}
		</hx-div>
		<hx-section class="proto-body">
			{#if viewer.notice}<hx-p role="status">{viewer.notice}</hx-p>{/if}
			{#if viewer.error}
				<hx-p role="alert">Reload this design to check its current version.</hx-p>
				<hx-button class="toggle" type="button" onclick={() => void viewer.refresh()}>Reload</hx-button>
			{:else if viewer.review}
				{@const current = viewer.review}
				{@const slug = prototypeSlug ?? selection.projectId.toLowerCase()}
				<hx-div class="layout" class:comments data-screen-size={size}>
					{#snippet canvas(motion?: PreviewMotion, onMotion?: (value: PreviewMotion) => void)}
						{#if liveSnippet && !comparing}
							<PreviewPlatformFrame from="prototype" projectId={selection.projectId} projectName={selection.projectId} pageName={displayTitle} {pageFactory} {urlHost} {endpoints} {labelsOn} platform={activePlatform} {partPlacements} {onPartTap}>{@render liveSnippet()}</PreviewPlatformFrame>
						{:else if prototypeCanvasVisible(isHubPage, comparing, currentPageId, initialPageId)}
							<PrototypeCanvas motion={motion ?? pageMotion} {onMotion} target={viewer.target} {pick} sending={viewer.sending} {labelsOn} platform={activePlatform} {partPlacements} pageName={isHubPage ? displayTitle : pageName || selection.part} {pageFactory} projectName={selection.projectId} {urlHost} {endpoints} {onPartTap} review={selected ? { ...current, images: [selected] } : current} title={displayTitle} />
						{:else}
							<EmptyMessage text={`No live render for ${currentPage?.label ?? 'this page'} yet.`} />
						{/if}
					{/snippet}
					{#if comparing}
						<ComparePreview lastUsed={{ read: readLastComparison, record: recordLastComparison }} activeCommentId={viewer.activeCommentId} projectId={prototypeSlug ?? (selection.projectId === 'Harness' ? 'harness' : selection.projectId)} prototypeSlug={slug} {nativeRequest} {allowedHosts} projectName={selection.part} rightKey={`p:${slug}:${selection.commit || selection.version}`} bind:stored commentMode={viewer.commentMode && !labelsOn} {labelsOn} platform={activePlatform} {partPlacements} {urlHost} {endpoints} {onPartTap} size={selected?.viewport === 'tablet' || selected?.viewport === 'phone' ? selected.viewport : effectiveSize} onComment={(value, version, page) => { viewer.selectComparison(value, version, page, selection.part); comments = true; }}>
							{#snippet children(motion, report)}{@render canvas(motion, report)}{/snippet}
						</ComparePreview>
					{:else}{@render canvas()}{/if}
					{#if comments}
						<hx-section class="oh-group" aria-label="Comments">
							{#if viewer.review.consumers.length}<hx-p>Used by {viewer.review.consumers.join(', ')}</hx-p>{/if}
							{#if viewer.context}<hx-p>{viewer.context}</hx-p>{/if}
							<CommentList target={viewer.target} {pick} review={viewer.review} bind:replying={viewer.replying} bind:draft={viewer.draft} sending={viewer.sending} sendToSession={viewer.sendToSession} send={() => viewer.send()} />
						</hx-section>
					{/if}
				</hx-div>
				{#if prototypeSlug}<PrototypeHistory slug={prototypeSlug} {nativeRequest} {prototypes} />{/if}
			{:else}<hx-p role="status">Loading design…</hx-p>{/if}
		</hx-section>
	</hx-div>
	{#if inspectedPart}<PartInspectorSheet part={inspectedPart} platformName={activePlatform?.name ?? null} onClose={onCloseInspector} onOpenHistory={onOpenPartHistory} onGoToPage={onGoToPartPage} />{/if}
</hx-dialog>
