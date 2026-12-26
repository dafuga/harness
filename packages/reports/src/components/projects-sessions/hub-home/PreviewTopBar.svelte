<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import HarnessIcon from '../../explorer-ui/HarnessIcon.svelte';
	import PreviewHeaderControls from './PreviewHeaderControls.svelte';
	import { PREVIEW_SCREEN_SIZES } from './previewPlatform';
	import type { PreviewPlatformScreenSize } from './previewHeader.types';
	import type { PreviewTopBarProps } from './PreviewTopBar.types';
	import './PreviewTopBar.css';

	let p: PreviewTopBarProps = $props();
	let rootEl = $state<HTMLElement>();
	let pagesOpen = $state(false);
	let sizeOpen = $state(false);

	const screenSize = $derived(p.screenSize ?? 'auto');
	const sizeOption = $derived(
		PREVIEW_SCREEN_SIZES.find((item) => item.id === screenSize) ?? PREVIEW_SCREEN_SIZES[0]
	);

	function sizeIcon(id: PreviewPlatformScreenSize): 'expand' | 'phone' | 'platforms' | 'desktop' {
		if (id === 'phone') return 'phone';
		if (id === 'tablet') return 'platforms';
		if (id === 'desktop') return 'desktop';
		return 'expand';
	}

	function closeMenus() {
		pagesOpen = false;
		sizeOpen = false;
	}

	function onWindowKeydown(event: KeyboardEvent) {
		if (event.key === 'Escape' && (pagesOpen || sizeOpen)) {
			event.stopPropagation();
			closeMenus();
		}
	}

	function onWindowClick(event: MouseEvent) {
		if (!pagesOpen && !sizeOpen) return;
		if (rootEl && event.target instanceof Node && !rootEl.contains(event.target)) closeMenus();
	}
</script>

<svelte:window onkeydown={onWindowKeydown} onclick={onWindowClick} />

<hx-header class="pvb-bar" bind:this={rootEl} data-part="PreviewTopBar" data-preview-part={p.partName}>
	{#if p.onBack}
		<hx-button type="button" class="pvb-ib" aria-label={p.backLabel ?? 'Back'} onclick={p.onBack}>
			<HarnessIcon name="chevron-left" size={20} />
		</hx-button>
	{/if}

	{#if p.pages?.length}
		<hx-div class="pvb-pg-wrap">
			<hx-button
				type="button"
				class="pvb-pg"
				aria-haspopup="menu"
				aria-expanded={pagesOpen}
				aria-label={`Page: ${p.title}. Show all pages`}
				disabled={p.pageSwitchDisabled}
				onclick={() => { pagesOpen = !pagesOpen; sizeOpen = false; p.onTogglePlatformMenu?.(false); }}
			>
				<hx-span class="pvb-title-row">
					<hx-h2 class="pvb-title">{p.title}</hx-h2>
					<HarnessIcon name="chevron-down" size={15} />
				</hx-span>
				{#if p.subtitle}<hx-span class="pvb-sub">{p.subtitle}</hx-span>{/if}
			</hx-button>
			{#if pagesOpen}
				<hx-div class="pvb-menu" role="menu" aria-label={p.pageMenuLabel ?? 'Pages'}>
					{#each p.pages as opt (opt.id)}
						{@const active = opt.id === p.currentPageId}
						<hx-button type="button" role="menuitemradio" aria-checked={active} class="pvb-nav" class:on={active} onclick={() => { p.onSelectPage?.(opt.id); pagesOpen = false; }}>
							<hx-span class="pvb-nav-label">{opt.label}</hx-span>
						</hx-button>
					{/each}
				</hx-div>
			{/if}
		</hx-div>
	{:else}
		<hx-div class="pvb-pg-static">
			<hx-h2 class="pvb-title">{p.title}</hx-h2>
			{#if p.subtitle}<hx-span class="pvb-sub">{p.subtitle}</hx-span>{/if}
		</hx-div>
	{/if}

	{#if p.showControls ?? true}
		<hx-div class="pvb-actions">
			<PreviewHeaderControls
				projectName={p.projectName}
				platforms={p.platforms}
				selectedPlatformId={p.selectedPlatformId}
				{screenSize}
				platformMenuOpen={p.platformMenuOpen}
				labelsOn={p.labelsOn}
				onTogglePlatformMenu={(next) => { if (next) closeMenus(); p.onTogglePlatformMenu?.(next); }}
				onSelectPlatform={p.onSelectPlatform}
				onSelectScreenSize={p.onSelectScreenSize}
				onToggleLabels={p.onToggleLabels}
			/>
			{#if p.showCompare}
				<hx-button type="button" class="pvb-pill" class:on={p.comparing} aria-label="Compare two versions" aria-pressed={p.comparing} onclick={p.onToggleCompare}>
					<hx-svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
						<hx-svg-rect x="3" y="5" width="7.5" height="14" rx="1.5" />
						<hx-svg-rect x="13.5" y="5" width="7.5" height="14" rx="1.5" />
					</hx-svg>
					<hx-span class="pvb-pill-label">Compare</hx-span>
				</hx-button>
			{/if}
			{#if (p.showScreenSize ?? true) && p.onSelectScreenSize}
				<hx-div class="pvb-size-wrap">
					<hx-button type="button" class="pvb-ib" class:on={sizeOpen} aria-haspopup="menu" aria-expanded={sizeOpen} aria-label={`Screen size: ${sizeOption.label}`} title={`Screen size: ${sizeOption.label}`} onclick={() => { sizeOpen = !sizeOpen; pagesOpen = false; p.onTogglePlatformMenu?.(false); }}>
						<HarnessIcon name={sizeIcon(screenSize)} size={18} />
					</hx-button>
					{#if sizeOpen}
						<hx-div class="pvb-menu pvb-menu-right" role="menu" aria-label="Screen size">
							{#each PREVIEW_SCREEN_SIZES as opt (opt.id)}
								{@const active = opt.id === screenSize}
								<hx-button type="button" role="menuitemradio" aria-checked={active} class="pvb-nav" class:on={active} onclick={() => { p.onSelectScreenSize?.(opt.id); sizeOpen = false; }}>
									<HarnessIcon name={sizeIcon(opt.id)} size={17} />
									<hx-span class="pvb-nav-label">{opt.label}</hx-span>
									{#if opt.hint}<hx-span class="pvb-nav-meta">{opt.hint}</hx-span>{/if}
								</hx-button>
							{/each}
						</hx-div>
					{/if}
				</hx-div>
			{/if}
			{#if p.extraActions}{@render p.extraActions()}{/if}
			{#if p.showComments}
				<hx-button type="button" class="pvb-pill" class:on={p.commentsOpen} aria-label={`Comments, ${p.commentCount ?? 0} open`} aria-expanded={p.commentsOpen} onclick={p.onToggleComments}>
					<HarnessIcon name="message" size={17} />
					{#if (p.commentCount ?? 0) > 0}<hx-span>{p.commentCount}</hx-span>{/if}
				</hx-button>
			{/if}
		</hx-div>
	{/if}
</hx-header>
