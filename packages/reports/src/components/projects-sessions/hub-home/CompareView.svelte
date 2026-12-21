<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import HarnessIcon from '../../explorer-ui/HarnessIcon.svelte';
	import EmptyMessage from './EmptyMessage.svelte';
	import StepList from './StepList.svelte';
	import VersionPicker from './VersionPicker.svelte';
	import {
		COMPARE_SCREEN_SIZES,
		computeElementPath,
		computeSpotCoordinates,
		leftPageChipLabel,
		shouldShowCompareBefore,
		syncScrollOffset,
		type ScrollSyncState
	} from './CompareView';
	import { buildPartTappedMessage } from './previewOverlay';
	import type { CompareViewProps } from './CompareView.types';
	import type { CompareKey } from './VersionPicker.types';
	import './CompareView.css';

	let p: CompareViewProps = $props();
	let leftPane = $state<HTMLElement>();
	let rightPane = $state<HTMLElement>();
	let leftPage = $state<HTMLElement>();
	let rightPage = $state<HTMLElement>();
	const scrollState: ScrollSyncState = { muted: null, until: 0 };

	const proj = $derived(p.projection);
	const left = $derived(proj.left);
	const right = $derived(proj.right);
	const leftSize = $derived(p.leftScreenSize ?? 'auto');
	const isMissingPage = $derived(proj.leftPageIndex < 0);
	const missingTitle = $derived(proj.missingPageTitle || p.rightPageTitle || 'This page');
	const showSheet = $derived(Boolean(p.sheetOpen || p.pickerOpen || p.leftMenuOpen));
	const showCompareBefore = $derived(shouldShowCompareBefore(proj.commentProgress, left.key));

	function handleScroll(target: HTMLElement | undefined, el: HTMLElement | undefined) {
		if (!proj.sync || !el || !target) return;
		syncScrollOffset(el, target, scrollState, performance.now());
	}

	function handlePaneTap(side: 'left' | 'right', event: MouseEvent) {
		const root = side === 'left' ? leftPage : rightPage;
		const el = event.target instanceof Element ? event.target : null;
		if (p.labelsOn && p.onPartTap) {
			const marked = el?.closest('[data-m], [data-part]');
			const part =
				marked?.getAttribute('data-m')?.split(' ')[0] ?? marked?.getAttribute('data-part');
			if (!part || !root?.contains(marked!)) return;
			event.preventDefault();
			event.stopPropagation();
			p.onPartTap(
				buildPartTappedMessage({
					part,
					project: proj.projectId,
					from: p.isApp ? 'app' : 'prototype',
					platform: p.platform?.id,
					side
				})
			);
			return;
		}
		if (!p.onPartSelect) return;
		const path = computeElementPath(el, root ?? null);
		if (path) p.onPartSelect({ side, path, sameVersion: proj.sameVersion });
	}

	$effect(() => {
		const el = leftPage;
		if (!el || (!p.onPartSelect && !p.labelsOn)) return;
		const onClick = (e: Event) => handlePaneTap('left', e as MouseEvent);
		el.addEventListener('click', onClick);
		return () => el.removeEventListener('click', onClick);
	});

	$effect(() => {
		const el = rightPage;
		if (!el || (!p.onPartSelect && !p.labelsOn)) return;
		const onClick = (e: Event) => handlePaneTap('right', e as MouseEvent);
		el.addEventListener('click', onClick);
		return () => el.removeEventListener('click', onClick);
	});
	function handleSpotPick(side: 'left' | 'right', event: MouseEvent) {
		if (!p.onPartSelect) return;
		const target = event.currentTarget instanceof Element ? event.currentTarget : null;
		const spot =
			target && event.detail > 0
				? computeSpotCoordinates(event.clientX, event.clientY, target.getBoundingClientRect())
				: { x: 0.5, y: 0.5 };
		p.onPartSelect({ side, path: [], sameVersion: proj.sameVersion, x: spot.x, y: spot.y });
	}
</script>

{#snippet unavailableCard(
	label: string,
	reason: string | null,
	fallbackKey?: CompareKey | null,
	fallbackLabel?: string | null
)}
	<hx-div class="axoff" role="status">
		<hx-h2>{label} is not available</hx-h2>
		<hx-p class="mut">{reason || 'This version cannot be opened right now.'}</hx-p>
		{#if fallbackKey}
			<hx-button type="button" class="cv-btn" onclick={() => p.onPickLeftKey?.(fallbackKey)}>
				{fallbackLabel || 'Compare with nearest version'}
			</hx-button>
		{/if}
	</hx-div>
{/snippet}

<hx-div
	class="cv-host"
	data-part="CompareView"
	data-harness-component="compare-view"
	data-labels-on={p.labelsOn ? 'true' : undefined}
	data-platform={p.platform?.id}
>
	<hx-div class="cv-root cmp" class:sh={showSheet} class:lbl={Boolean(p.labelsOn)}>
		<hx-div id="cvl" class="cv-bar cv-left-bar">
			<hx-button
				type="button"
				class="cvn"
				data-picker-trigger="true"
				aria-expanded={Boolean(p.pickerOpen)}
				aria-label={`Compare with: ${left.label}. Change`}
				onclick={() => p.onTogglePicker?.()}
			>
				<hx-strong
					><hx-span>{left.label}</hx-span><HarnessIcon name="chevron-right" size={15} /></hx-strong
				>
				<hx-span class="mut"
					>{proj.sameVersion ? 'Same version on both sides' : 'Compare with'}</hx-span
				>
			</hx-button>
			<hx-span class="cvh0">
				{#if !proj.sync}
					<hx-button
						type="button"
						class="cv-chip"
						aria-expanded={Boolean(p.leftMenuOpen)}
						aria-label="Page and size of this side"
						onclick={() => p.onToggleLeftMenu?.()}
					>
						{leftPageChipLabel(proj.availableLeftPages, proj.leftPageIndex, leftSize)}
					</hx-button>
				{/if}
				<hx-button
					type="button"
					class="cv-chip"
					class:on={proj.sync}
					aria-pressed={proj.sync}
					title="Page, scroll and screen size move together"
					onclick={() => p.onSyncChange?.(!proj.sync)}
				>
					{proj.sync ? 'In sync' : 'Sync off'}
				</hx-button>
			</hx-span>
		</hx-div>

		<hx-div id="cvr" class="cv-bar cv-right-bar">
			<hx-div class="cvn">
				<hx-strong>
					<hx-span>{right.label}</hx-span>
					{#if right.isFresh}<hx-span class="cv-pill">New</hx-span>{/if}
				</hx-strong>
				<hx-span class="mut">{p.isApp ? 'You are working on this one' : 'Latest version'}</hx-span>
			</hx-div>
			<hx-span class="cvh0">
				<hx-button
					type="button"
					class="cv-btn cvb"
					aria-label="Comment"
					onclick={() => p.onComment?.()}
				>
					<hx-span aria-hidden="true">+</hx-span><hx-span>Comment</hx-span>
				</hx-button>
			</hx-span>
		</hx-div>

		<hx-div
			id="cva"
			class="cv-pane cv-left-pane"
			data-side="left"
			bind:this={leftPane}
			onscroll={() => handleScroll(rightPane, leftPane)}
		>
			{#if isMissingPage}
				<hx-div class="axoff" role="status">
					<hx-h2>{missingTitle} is not in {left.label}</hx-h2>
					<hx-p class="mut">Pick one of its pages, or compare with something else.</hx-p>
					<EmptyMessage text={`Available pages in ${left.label}`} />
					<hx-div class="row">
						{#each proj.availableLeftPages as pg (pg.index)}
							<hx-button type="button" class="cv-btn" onclick={() => p.onPickLeftPage?.(pg.index)}
								>{pg.name}</hx-button
							>
						{/each}
					</hx-div>
				</hx-div>
			{:else if proj.timelineSingleSideOnly}
				<hx-div class="axoff" role="status">
					<hx-h2>The timeline plays on one side</hx-h2>
					<hx-p class="mut">Open another page to see both versions.</hx-p>
				</hx-div>
			{:else if !left.available}
				{@render unavailableCard(
					left.label,
					left.unavailableReason,
					left.fallbackKey,
					left.fallbackLabel
				)}
			{:else}
				<hx-div class="cv-zoom"
					><hx-div class="cv-frame">
						<hx-div
							class="page"
							role="region"
							aria-label={`Left preview: ${left.label}`}
							data-screen-size={leftSize}
							bind:this={leftPage}
						>
							{@render p.leftPreview?.()}
							{#if p.commentMode && !p.labelsOn}
								<hx-button
									type="button"
									class="cv-spot-overlay"
									data-spot-overlay="left"
									aria-label={`Pick a spot on ${left.label} to comment`}
									onclick={(e: MouseEvent) => handleSpotPick('left', e)}
								></hx-button>
							{/if}
						</hx-div>
					</hx-div></hx-div
				>
			{/if}
		</hx-div>

		<hx-div
			id="pvc"
			class="cv-pane cv-right-pane"
			data-side="right"
			bind:this={rightPane}
			onscroll={() => handleScroll(leftPane, rightPane)}
		>
			{#if !right.available}
				{@render unavailableCard(right.label, right.unavailableReason)}
			{:else}
				<hx-div class="cv-zoom"
					><hx-div class="cv-frame">
						<hx-div
							class="page"
							role="region"
							aria-label={`Right preview: ${right.label}`}
							bind:this={rightPage}
						>
							{@render p.rightPreview?.()}
							{#if p.commentMode && !p.labelsOn}
								<hx-button
									type="button"
									class="cv-spot-overlay"
									data-spot-overlay="right"
									aria-label={`Pick a spot on ${right.label} to comment`}
									onclick={(e: MouseEvent) => handleSpotPick('right', e)}
								></hx-button>
							{/if}
						</hx-div>
					</hx-div></hx-div
				>
			{/if}
		</hx-div>

		<hx-div id="pvp" class="cv-pins">{@render p.pins?.()}</hx-div>

		{#if proj.commentProgress}
			<hx-div class="cv-progress-wrap">
				<StepList
					compact
					label="Progress of this comment"
					steps={proj.commentProgress.steps.map((step, index) => ({
						id: String(index),
						label: step.label,
						status: step.state === 'now' ? ('current' as const) : step.state,
						spinning: step.spinning
					}))}
				/>
				{#if showCompareBefore && proj.commentProgress.compareBeforeKey}
					<hx-div class="cvbf">
						<hx-button
							type="button"
							class="cv-btn"
							onclick={() =>
								proj.commentProgress?.compareBeforeKey &&
								p.onCompareBefore?.(proj.commentProgress.compareBeforeKey)}
						>
							Compare with the version before
						</hx-button>
					</hx-div>
				{/if}
			</hx-div>
		{/if}

		{#if p.pickerOpen}
			<hx-div class="cv-sheet">
				<VersionPicker
					projectName={p.projectName}
					options={proj.picker}
					selectedKey={left.key}
					activeTab={p.pickerTab}
					onTabChange={p.onPickerTabChange}
					onPick={p.onPickLeftKey}
					onClose={p.onClosePicker}
				/>
			</hx-div>
		{:else if p.leftMenuOpen}
			<hx-div class="cv-sheet">
				<hx-section class="pvs" aria-label="Page and size of this side">
					<hx-div class="pt">
						<hx-strong>Only {left.label}</hx-strong>
						<hx-button
							type="button"
							class="vp-close"
							aria-label="Close"
							onclick={() => p.onCloseLeftMenu?.()}
							><HarnessIcon name="close" size={18} /></hx-button
						>
					</hx-div>
					<hx-div class="cvsz" role="group" aria-label="Screen size">
						{#each COMPARE_SCREEN_SIZES as sz (sz.id)}
							<hx-button
								type="button"
								class="cv-chip"
								class:on={leftSize === sz.id}
								aria-pressed={leftSize === sz.id}
								onclick={() => p.onPickLeftScreenSize?.(sz.id)}>{sz.label}</hx-button
							>
						{/each}
					</hx-div>
					<hx-div class="pvl">
						{#each proj.availableLeftPages as pg (pg.index)}
							<hx-button
								type="button"
								class="cv-btn"
								aria-pressed={proj.leftPageIndex === pg.index}
								onclick={() => p.onPickLeftPage?.(pg.index)}>{pg.name}</hx-button
							>
						{/each}
					</hx-div>
				</hx-section>
			</hx-div>
		{:else if p.sheetOpen && p.sideSheet}
			<hx-div class="cv-sheet">{@render p.sideSheet()}</hx-div>
		{/if}
	</hx-div>
</hx-div>
