<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import './PrototypePage.css';
	import {
		comparisonAccess,
		usePreview
	} from '$reports/lib/projects-sessions/hub-home/nativeProjectPreview';
	import { attachImportSessionSender } from '$reports/lib/projects-sessions/hub-home/prototypeSessionComment';
	import { PrototypePageReview } from './prototypePageReview.svelte';
	const bridges = usePreview();
	const viewer = new PrototypePageReview(async () =>
		attachImportSessionSender(await read(selection), {
			slug: prototypeSlug,
			access: () => comparisonAccess(bridges(), prototypeSlug!, prototypeSlug, nativeRequest),
			host: allowedHosts?.[0]
		})
	);
	import ComparePreview from './ComparePreview.svelte';
	import type { CompareLastUsedStore } from '$reports/lib/projects-sessions/hub-home/CompareFactory.types';
	import type { PreviewMotion } from './AppWindow.types';
	let stored = $state.raw<CompareLastUsedStore>({});
	let comparing = $state(false);

	import CommentList from './CommentList.svelte';
	import { onMount } from 'svelte';
	import DetailPanel from './DetailPanel.svelte';
	import HarnessIcon from '../../explorer-ui/HarnessIcon.svelte';
	import type {
		Review,
		ReviewReader,
		PrototypeRevisionRequest,
		ReviewTarget,
		Selection
	} from '$reports/lib/projects-sessions/hub-home/prototypeReview.types';
	import PrototypeCanvas, { createImageSelector } from './PrototypeCanvas.svelte';
	import PrototypeHistory from './PrototypeHistory.svelte';
	import LabelOverlayToggle from './LabelOverlayToggle.svelte';
	import PartInspectorSheet from './PartInspectorSheet.svelte';
	import PlatformPicker from './PlatformPicker.svelte';
	import PreviewMetaStrip from './PreviewMetaStrip.svelte';
	import { platformEffectiveScreenSize } from './previewPlatform';
	import type { PreviewHeaderProps } from './previewHeader.types';
	import { formatPartRevision } from '$reports/lib/projects-sessions/hub-home/partHistory';
	import '$reports/lib/styles/hub-home/opus-home.css';

	let size = $state<'desktop' | 'tablet' | 'phone'>('desktop');
	let labelsOn = $state(false);
	let platformMenuOpen = $state(false);
	let localPlatformId = $state<string | null>(null);
	let {
		selection,
		read,
		close,
		prototypeSlug,
		nativeRequest,
		allowedHosts,
		platforms,
		selectedPlatformId,
		partPlacements,
		inspectedPart,
		commit,
		build,
		pageName,
		pageFactory,
		urlHost,
		endpoints,
		commitLine,
		buildLine,
		onPlatformChange,
		onPartTap,
		onCloseInspector,
		onOpenPartHistory,
		onGoToPartPage,
		onComparePage
	}: PreviewHeaderProps & {
		prototypeSlug?: string;
		nativeRequest?: PrototypeRevisionRequest;
		allowedHosts?: readonly string[];
		selection: Selection;
		read: ReviewReader;
		close: () => void;
	} = $props();
	const activePlatformId = $derived(
		selectedPlatformId !== undefined ? selectedPlatformId : localPlatformId
	);
	const activePlatform = $derived(
		platforms?.find((item) => item.id === activePlatformId && !item.disabled) ?? null
	);
	const effectiveSize = $derived<'desktop' | 'tablet' | 'phone'>(
		platformEffectiveScreenSize(size, activePlatform?.id) as 'desktop' | 'tablet' | 'phone'
	);

	let chosen = $state.raw<Review['images'][number]>();
	const subtitle = $derived(formatPartRevision(selection) ?? selection.version);
	const selectImage = createImageSelector();
	const images = $derived(viewer.review?.images ?? []);
	const sharedVersion = $derived(images.every((image) => image.state === selection.version));
	const selected = $derived(selectImage(images, chosen));

	function change(next: number) {
		if (!viewer.sending && next !== images.indexOf(selected)) {
			chosen = images[next];
			viewer.target = undefined;
			viewer.replying = undefined;
			viewer.clearComparison();
		}
	}
	function pick(next?: ReviewTarget, threadId?: string) {
		if (viewer.sending) return;
		const image =
			next &&
			images.find(
				(row) =>
					row.sha256 === next.imageSha256 &&
					row.state === next.state &&
					row.viewport === next.viewport
			);
		if (next && !image) return;
		if (image) chosen = image;
		viewer.replying = threadId;
		viewer.target = next;
		comments = true;
		viewer.notice = '';
		viewer.clearComparison();
	}

	let comments = $state(false);
	let dialog: HTMLDialogElement;
	onMount(() => {
		dialog.showModal();
		void viewer.refresh();
	});
</script>

<hx-dialog class="prototype" bind:this={dialog} aria-label={selection.part} onclose={close}>
	<DetailPanel kind="part" title={selection.part} {subtitle} onBack={() => dialog.close()}>
		{#snippet actions()}
			{#if viewer.review}
				{#if platforms?.length}
					<PlatformPicker
						projectName={selection.part}
						{platforms}
						selectedPlatformId={activePlatform?.id ?? null}
						screenSize={effectiveSize}
						open={platformMenuOpen}
						onToggleOpen={(next) => (platformMenuOpen = next)}
						onSelectPlatform={(next) => {
							localPlatformId = next;
							onPlatformChange?.(next);
						}}
						onSelectScreenSize={(next) => {
							if (next !== 'auto') size = next;
						}}
					/>
				{/if}
				<LabelOverlayToggle {labelsOn} onToggle={(next) => (labelsOn = next)} />
				<hx-button
					class="toggle"
					type="button"
					aria-label="Compare two versions"
					aria-pressed={comparing}
					onclick={() => {
						comparing = !comparing;
						viewer.clearComparison();
					}}>Compare</hx-button
				>
				{#if comparing}
					{#if viewer.review.html}<hx-select aria-label="Screen size" bind:value={size}
							><hx-option value="desktop">Desktop</hx-option><hx-option value="tablet"
								>Tablet</hx-option
							><hx-option value="phone">Phone</hx-option></hx-select
						>{/if}
				{/if}{/if}
			{#if images.length > 1}
				<hx-span class="toggle sizes">
					<HarnessIcon name="platforms" size={20} />
					<hx-select
						aria-label="Screen size"
						title="Screen size"
						value={images.indexOf(selected)}
						onchange={(event) => change(event.currentTarget.selectedIndex)}
					>
						{#each images as image, index}
							<hx-option value={index}
								>{sharedVersion ? image.viewport : image.state + ' · ' + image.viewport}</hx-option
							>
						{/each}
					</hx-select>
				</hx-span>
			{/if}
			{#if viewer.review}
				<hx-button
					class="toggle"
					type="button"
					aria-label={`Comments, ${viewer.review.messages.length} open`}
					aria-expanded={comments}
					onclick={() => (comments = !comments)}
				>
					<HarnessIcon name="message" size={20} />
					{viewer.review.messages.length}
				</hx-button>
			{/if}
		{/snippet}
		<hx-section class="oh-page" data-part="PrototypePage" data-harness-component="prototype-page">
			{#if viewer.review}
				<PreviewMetaStrip
					subject={pageName || selection.part}
					platformName={activePlatform?.name ?? null}
					{commit}
					{build}
					{commitLine}
					{buildLine}
					showCompare={!comparing}
					{onComparePage}
				/>
			{/if}
			{#if viewer.notice}<hx-p role="status">{viewer.notice}</hx-p>{/if}
			{#if viewer.error}
				<hx-p role="alert">Reload this design to check its current version.</hx-p>
				<hx-button class="toggle" type="button" onclick={() => void viewer.refresh()}
					>Reload</hx-button
				>
			{:else if viewer.review}
				{@const current = viewer.review}
				{@const slug = prototypeSlug ?? selection.projectId.toLowerCase()}<hx-div
					class="layout"
					class:comments
				>
					{#snippet canvas(motion?: PreviewMotion, onMotion?: (value: PreviewMotion) => void)}
						<PrototypeCanvas
							{motion}
							{onMotion}
							target={viewer.target}
							{pick}
							sending={viewer.sending}
							{labelsOn}
							platform={activePlatform}
							{partPlacements}
							pageName={pageName || selection.part}
							{pageFactory}
							projectName={selection.projectId}
							{urlHost}
							{endpoints}
							{onPartTap}
							review={selected ? { ...current, images: [selected] } : current}
							title={selection.part}
						/>
					{/snippet}
					{#if comparing}
						<ComparePreview
							activeCommentId={viewer.activeCommentId}
							projectId={prototypeSlug ??
								(selection.projectId === 'Harness' ? 'harness' : selection.projectId)}
							prototypeSlug={slug}
							{nativeRequest}
							{allowedHosts}
							projectName={selection.part}
							rightKey={`p:${slug}:${selection.commit || selection.version}`}
							bind:stored
							commentMode={viewer.commentMode && !labelsOn}
							{labelsOn}
							platform={activePlatform}
							{partPlacements}
							{urlHost}
							{endpoints}
							{onPartTap}
							size={selected?.viewport === 'tablet' || selected?.viewport === 'phone'
								? selected.viewport
								: effectiveSize}
							onComment={(value, version, page) => {
								viewer.selectComparison(value, version, page, selection.part);
								comments = true;
							}}
						>
							{#snippet children(motion, report)}{@render canvas(motion, report)}{/snippet}
						</ComparePreview>
					{:else}{@render canvas()}{/if}
					{#if comments}
						<hx-section class="oh-group" aria-label="Comments">
							{#if viewer.review.consumers.length}<hx-p
									>Used by {viewer.review.consumers.join(', ')}</hx-p
								>{/if}
							{#if viewer.context}<hx-p>{viewer.context}</hx-p>{/if}<CommentList
								target={viewer.target}
								{pick}
								review={viewer.review}
								bind:replying={viewer.replying}
								bind:draft={viewer.draft}
								sending={viewer.sending}
								sendToSession={viewer.sendToSession}
								send={() => viewer.send()}
							/>
						</hx-section>
					{/if}
				</hx-div>
				{#if prototypeSlug}<PrototypeHistory slug={prototypeSlug} {nativeRequest} />{/if}
			{:else}<hx-p role="status">Loading design…</hx-p>{/if}
		</hx-section>
	</DetailPanel>
	{#if inspectedPart}
		<PartInspectorSheet
			part={inspectedPart}
			platformName={activePlatform?.name ?? null}
			onClose={onCloseInspector}
			onOpenHistory={onOpenPartHistory}
			onGoToPage={onGoToPartPage}
		/>
	{/if}
</hx-dialog>
