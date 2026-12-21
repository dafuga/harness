<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import HarnessIcon from '../../explorer-ui/HarnessIcon.svelte';
	import CompareBatch from '../CompareBatch.svelte';
	import CompareSheetHost from './CompareSheetHost.svelte';
	import EmptyMessage from './EmptyMessage.svelte';
	import StepList from './StepList.svelte';
	import {
		computeElementPath,
		computeSpotCoordinates,
		isVisualReview,
		leftPageChipLabel,
		shouldShowCompareBefore,
		syncScrollOffset,
		type ScrollSyncState
	} from './CompareView';
	import { buildPartTappedMessage, parsePartTappedMessage } from './previewOverlay';
	import {onMount} from 'svelte';
 import type { CompareViewProps, VisualReview } from './CompareView.types';
	import './CompareView.css';

 const reviewUrl='/api/hub-home?visual-review';
 let review=$state.raw<VisualReview|null>(null);
 let dialog=$state<HTMLDialogElement>();
 let saving=$state(false);
 let problem=$state('');
 onMount(()=>{
  if((p.projectName??proj.projectId??'').toLowerCase()!=='harness')return;
  void fetch(reviewUrl,{cache:'no-store'}).then(async r=>{if(!r.ok)return;const data:unknown=await r.json();review=isVisualReview(data)?data:null}).catch(()=>undefined);
 });
 async function decide(action:'approve'|'reject'){
  if(!review||saving)return;
  saving=true;
  problem='';
  try{
   const response=await fetch(reviewUrl,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,key:review.key})});
   if(!response.ok)throw Error();
   dialog?.close();
   review=null;
  }catch{problem='Could not save this decision. Reopen Compare to check the current difference.'}
  finally{saving=false}
 }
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

	function tapLabelPart(side: 'left' | 'right', root: HTMLElement | undefined, event: MouseEvent) {
		const el = event.target instanceof Element ? event.target : null;
		const marked = el?.closest('[data-m], [data-part]');
		if (!marked || !root?.contains(marked)) return;
		event.preventDefault();
		event.stopPropagation();
		const raw = marked.getAttribute('data-m')?.split(' ')[0] ?? marked.getAttribute('data-part') ?? '';
		const parsed = parsePartTappedMessage(buildPartTappedMessage({ part: raw, project: proj.projectId, from: p.isApp ? 'app' : 'prototype', platform: p.platform?.id, side }));
		if (parsed && p.onPartTap) p.onPartTap(parsed);
	}

	function handlePaneTap(side: 'left' | 'right', event: MouseEvent) {
		const root = side === 'left' ? leftPage : rightPage;
		if (p.labelsOn) return tapLabelPart(side, root, event);
		if (!p.onPartSelect) return;
		const el = event.target instanceof Element ? event.target : null;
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
		if (!p.onPartSelect || p.labelsOn) return;
		const target = event.currentTarget instanceof Element ? event.currentTarget : null;
		const spot =
			target && event.detail > 0
				? computeSpotCoordinates(event.clientX, event.clientY, target.getBoundingClientRect())
				: { x: 0.5, y: 0.5 };
		p.onPartSelect({ side, path: [], sameVersion: proj.sameVersion, x: spot.x, y: spot.y });
	}
</script>

{#snippet unavailableCard(label: string, reason: string | null, fallbackKey?: typeof left.fallbackKey, fallbackLabel?: string | null)}
	<hx-div class="axoff" role="status">
		<hx-h2>{label} is not available</hx-h2>
		<hx-p class="mut">{reason || 'This version cannot be opened right now.'}</hx-p>
		{#if fallbackKey}
			<hx-button type="button" class="cv-btn" onclick={() => p.onPickLeftKey?.(fallbackKey)}>{fallbackLabel || 'Compare with nearest version'}</hx-button>
		{/if}
	</hx-div>
{/snippet}

<hx-div class="cv-host" data-part="CompareView" data-harness-component="compare-view" data-labels-on={p.labelsOn ? 'true' : undefined} data-platform={p.platform?.id}>
	<hx-div class="cv-root cmp" class:sh={showSheet} class:lbl={Boolean(p.labelsOn)}>
		<hx-div id="cvl" class="cv-bar cv-left-bar">
			<hx-button type="button" class="cvn" data-picker-trigger="true" aria-expanded={Boolean(p.pickerOpen)} aria-label={`Compare with: ${left.label}. Change`} onclick={() => p.onTogglePicker?.()}>
				<hx-strong><hx-span>{left.label}</hx-span><HarnessIcon name="chevron-right" size={15} /></hx-strong>
				<hx-span class="mut">{proj.sameVersion ? 'Same version on both sides' : 'Compare with'}</hx-span>
			</hx-button>
			<hx-span class="cvh0">
				{#if !proj.sync}
					<hx-button type="button" class="cv-chip" aria-expanded={Boolean(p.leftMenuOpen)} aria-label="Page and size of this side" onclick={() => p.onToggleLeftMenu?.()}>{leftPageChipLabel(proj.availableLeftPages, proj.leftPageIndex, leftSize)}</hx-button>
				{/if}
				<hx-button type="button" class="cv-chip" class:on={proj.sync} aria-pressed={proj.sync} title="Page, scroll and screen size move together" onclick={() => p.onSyncChange?.(!proj.sync)}>{proj.sync ? 'In sync' : 'Sync off'}</hx-button>
			</hx-span>
		</hx-div>

		<hx-div id="cvr" class="cv-bar cv-right-bar">
			<hx-div class="cvn">
				<hx-strong><hx-span>{right.label}</hx-span>{#if right.isFresh}<hx-span class="cv-pill">New</hx-span>{/if}</hx-strong>
				<hx-span class="mut">{p.isApp ? 'You are working on this one' : 'Latest version'}</hx-span>
			</hx-div>
			<hx-span class="cvh0">
				 {#if (p.projectName??proj.projectId??'').toLowerCase()==='harness'}<CompareBatch />{/if}
				 {#if review}<hx-button type="button" class="cv-chip" onclick={()=>dialog?.showModal()}>{review.build ? 'Review build' : 'Review difference'}</hx-button>{/if}
    <hx-button type="button" class="cv-btn cvb" aria-label="Comment"  onclick={() => p.onComment?.()}><hx-span aria-hidden="true">+</hx-span><hx-span>Comment</hx-span></hx-button>
			</hx-span>
		</hx-div>

		<hx-div id="cva" class="cv-pane cv-left-pane" data-side="left" bind:this={leftPane} onscroll={() => handleScroll(rightPane, leftPane)}>
			{#if isMissingPage}
				<hx-div class="axoff" role="status">
					<hx-h2>{missingTitle} is not in {left.label}</hx-h2>
					<hx-p class="mut">Pick one of its pages, or compare with something else.</hx-p>
					<EmptyMessage text={`Available pages in ${left.label}`} />
					<hx-div class="row">{#each proj.availableLeftPages as pg (pg.index)}<hx-button type="button" class="cv-btn" onclick={() => p.onPickLeftPage?.(pg.index)}>{pg.name}</hx-button>{/each}</hx-div>
				</hx-div>
			{:else if proj.timelineSingleSideOnly}
				<hx-div class="axoff" role="status"><hx-h2>The timeline plays on one side</hx-h2><hx-p class="mut">Open another page to see both versions.</hx-p></hx-div>
			{:else if !left.available}
				{@render unavailableCard(left.label, left.unavailableReason, left.fallbackKey, left.fallbackLabel)}
			{:else}
				<hx-div class="cv-zoom"><hx-div class="cv-frame"><hx-div class="page" role="region" aria-label={`Left preview: ${left.label}`} data-screen-size={leftSize} bind:this={leftPage}>
					{@render p.leftPreview?.()}
					{#if p.commentMode && !p.labelsOn}<hx-button type="button" class="cv-spot-overlay" data-spot-overlay="left" aria-label={`Pick a spot on ${left.label} to comment`} onclick={(e: MouseEvent) => handleSpotPick('left', e)}></hx-button>{/if}
				</hx-div></hx-div></hx-div>
			{/if}
		</hx-div>

		<hx-div id="pvc" class="cv-pane cv-right-pane" data-side="right" bind:this={rightPane} onscroll={() => handleScroll(leftPane, rightPane)}>
			{#if !right.available}
				{@render unavailableCard(right.label, right.unavailableReason)}
			{:else}
				<hx-div class="cv-zoom"><hx-div class="cv-frame"><hx-div class="page" role="region" aria-label={`Right preview: ${right.label}`} bind:this={rightPage}>
					{@render p.rightPreview?.()}
					{#if p.commentMode && !p.labelsOn}<hx-button type="button" class="cv-spot-overlay" data-spot-overlay="right" aria-label={`Pick a spot on ${right.label} to comment`} onclick={(e: MouseEvent) => handleSpotPick('right', e)}></hx-button>{/if}
				</hx-div></hx-div></hx-div>
			{/if}
		</hx-div>

		<hx-div id="pvp" class="cv-pins">{@render p.pins?.()}</hx-div>

		{#if proj.commentProgress}
			<hx-div class="cv-progress-wrap">
				<StepList compact label="Progress of this comment" steps={proj.commentProgress.steps.map((s, i) => ({ id: String(i), label: s.label, status: s.state === 'now' ? ('current' as const) : s.state, spinning: s.spinning }))} />
				{#if showCompareBefore && proj.commentProgress.compareBeforeKey}
					<hx-div class="cvbf"><hx-button type="button" class="cv-btn" onclick={() => proj.commentProgress?.compareBeforeKey && p.onCompareBefore?.(proj.commentProgress.compareBeforeKey)}>Compare with the version before</hx-button></hx-div>
				{/if}
			</hx-div>
		{/if}

		<CompareSheetHost projectName={p.projectName} leftLabel={left.label} selectedKey={left.key} picker={proj.picker} availableLeftPages={proj.availableLeftPages} leftPageIndex={proj.leftPageIndex} {leftSize} pickerOpen={p.pickerOpen} pickerTab={p.pickerTab} leftMenuOpen={p.leftMenuOpen} sheetOpen={p.sheetOpen} sideSheet={p.sideSheet} onPickerTabChange={p.onPickerTabChange} onPickLeftKey={p.onPickLeftKey} onClosePicker={p.onClosePicker} onCloseLeftMenu={p.onCloseLeftMenu} onPickLeftScreenSize={p.onPickLeftScreenSize} onPickLeftPage={p.onPickLeftPage} />
	</hx-div>
</hx-div>

{#if review}
 <hx-dialog bind:this={dialog} aria-label="Review screenshot difference" class="visual-review">
  <hx-h2>{review.id.replace(/^(component|page)-/, '').replaceAll('-', ' · ')}</hx-h2>
  {#if review.build}
   <hx-p>Design match {review.build.match.toFixed(2)}% · Prototype {review.version}</hx-p>
   <hx-p>Approval {review.build.previous ? 'replaces' : 'sets'} the regression reference for this state and size. The design target stays unchanged.</hx-p>
  {:else}
   <hx-p>Prototype {review.version} · Approval covers only this design difference. The build reference stays unchanged.</hx-p>
  {/if}
  <hx-div class="review-images">
   {#each [[review.build?.previous ? 'Approved build' : 'Prototype',review.reference],['Built Hub',review.actual],['Difference',review.diff]] as pair}
    <hx-div><hx-strong>{pair[0]}</hx-strong><hx-img alt={pair[0]} src={'data:image/png;base64,'+pair[1]} /></hx-div>
   {/each}
  </hx-div>
  {#if problem}<hx-p role="alert">{problem}</hx-p>{/if}
  <hx-button class="btn pri" disabled={saving} onclick={()=>decide('approve')}>{review.build ? 'Approve build reference' : 'Approve difference'}</hx-button>
  <hx-button class="btn" disabled={saving} onclick={()=>decide('reject')}>Reject</hx-button>
  <hx-button class="btn" disabled={saving} onclick={()=>dialog?.close()}>Close</hx-button>
 </hx-dialog>
{/if}
<style>
	.visual-review {
		width: min(96vw, 1200px);
		max-width: 96vw;
		max-height: 94dvh;
		background: var(--hx-color-surface);
		color: inherit;
		border: 0;
		border-radius: var(--hx-radius-xlarge);
		padding: var(--hx-space-20);
		overflow: auto;
	}
	.review-images {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 260px), 1fr));
		gap: var(--hx-space-12);
		margin: var(--hx-space-16) 0;
	}
	.visual-review::backdrop {
		background: var(--hx-color-scrim);
	}
	.review-images img {
		display: block;
		width: 100%;
		margin-top: var(--hx-space-8);
	}
</style>
