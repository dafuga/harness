<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import { getContext, untrack } from 'svelte';
	import ComparePreview from './ComparePreview.svelte';
	import type { CompareLastUsedStore } from '$reports/lib/projects-sessions/hub-home/CompareFactory.types';
	import { readLastComparison, recordLastComparison } from '$reports/lib/projects-sessions/hub-home/CompareFactory';
	import type { PreviewMotion } from './AppWindow.types';
	import { computeOpenCommentCounts } from './AppPage';
	import type { AppPageProps } from './AppPage.types';
	import type { AppPartSelection, AppScreenSize } from './AppWindow.types';
	import type { PreviewPlatformScreenSize } from './previewHeader.types';
	import AppWindow from './AppWindow.svelte';
	import { environmentBadge } from './BrowserBar';
	import BrowserBar from './BrowserBar.svelte';
	import CommentList from './CommentList.svelte';
	import EmptyMessage from './EmptyMessage.svelte';
	import PartInspectorSheet from './PartInspectorSheet.svelte';
	import PreviewMetaStrip from './PreviewMetaStrip.svelte';
	import PreviewTopBar from './PreviewTopBar.svelte';
	import StatusLabel from './StatusLabel.svelte';
	import UndoMessage from './UndoMessage.svelte';
	import { platformEffectiveScreenSize, screenSizeForWidth } from './previewPlatform';
	import { AppPageControls } from './appPageControls.svelte';
	import '$reports/lib/styles/hub-home/opus-home.css';
	import './AppPage.css';

	let p: AppPageProps = $props();
	const controls = new AppPageControls();
	const account = getContext<(() => string | undefined) | undefined>('harness:workspace-account');
	let stored = $state.raw<CompareLastUsedStore>({});
	let comparing = $state(false);
	let comparison = $state<{ note: string; version: string; page: string }>();
	let commentMode = $state(false);
	let commentsOpen = $state(untrack(() => p.initialCommentsOpen ?? false));
	let labelsOn = $state(false);
	let platformMenuOpen = $state(false);
	let localPlatformId = $state<string | null>(null);
	let selectedSize = $state<PreviewPlatformScreenSize | undefined>(undefined);
	let viewportWidth = $state(typeof window !== 'undefined' ? window.innerWidth : 1440);
	let replying = $state<string>();
	let selectedPart = $state<AppPartSelection | null>(null);
	let currentPage = $state('');
	let notice = $state('');

	const activePlatformId = $derived(p.selectedPlatformId !== undefined ? p.selectedPlatformId : localPlatformId);
	const activePlatform = $derived(p.platforms?.find((item) => item.id === activePlatformId && !item.disabled) ?? null);
	const context = $derived(replying ? '' : (comparison?.note ?? ''));
	$effect(() => {
		if (controls.reset(p.projectId)) {
			selectedSize = undefined; selectedPart = null; replying = undefined; currentPage = notice = ''; comparison = undefined; comparing = false;
		}
	});
	const barScreenSize = $derived<PreviewPlatformScreenSize>(selectedSize ?? p.initialScreenSize ?? 'auto');
	const resolvedBarSize = $derived(barScreenSize === 'auto' ? screenSizeForWidth(viewportWidth) : barScreenSize);
	const screenSize = $derived<AppScreenSize>(platformEffectiveScreenSize(resolvedBarSize, activePlatform?.id) as AppScreenSize);
	const activeEnv = $derived(controls.active(p));
	const place = $derived(activeEnv ? {
		account: account?.()?.trim() ?? '',
		project: p.projectId,
		target: JSON.stringify([activeEnv.id, activeEnv.version])
	} : null);
	const scopeKey = $derived(place ? JSON.stringify(place) : '');
	const openCounts = $derived(computeOpenCommentCounts(p.environments, p.commentsByEnvironment ?? {}));
	const review = $derived(controls.review(p, activeEnv, selectedPart, { currentPage, comparison }));
	$effect.pre(() => { if (place && review?.comment) controls.initialize(scopeKey, place); });
	const reload = $derived(p.onReload ? () => void p.onReload?.(activeEnv?.id) : undefined);
	const projectLabel = $derived(p.projectName?.trim() || 'App');
	const activePageOption = $derived(p.pages?.find((item) => item.id === currentPage || item.label === (currentPage || p.pageName)) ?? p.pages?.[0]);
	const activePageName = $derived(activePageOption?.label?.trim() || currentPage.trim() || p.pageName?.trim() || '');
	const headerTitle = $derived(activePageName || projectLabel);
	const headerSubtitle = $derived(headerTitle === projectLabel ? null : projectLabel);

	function pickEnv(nextId: string) {
		if (!controls.pick(p, activeEnv, nextId)) return;
		currentPage = ''; comparison = undefined; replying = undefined; selectedPart = null;
	}
	async function submitDraft() {
		const scope = scopeKey;
		const result = await controls.submit(review?.comment, scope, replying ? undefined : comparison, replying);
		if (scope !== scopeKey || !result) return;
		if (result.ok) { comparison = undefined; commentMode = false; replying = undefined; selectedPart = null; }
		notice = result.notice;
	}
</script>

<svelte:window bind:innerWidth={viewportWidth} />

<hx-section class="ap-shell" data-part="AppPage" data-harness-component="app-page" data-project-id={p.projectId} aria-label="App environment viewer">
	<hx-div class="ap-chrome">
		<PreviewTopBar partName="AppPage" title={headerTitle} subtitle={headerSubtitle} projectName={projectLabel} backLabel="Back to the Hub" onBack={p.onBack} pages={p.pages} currentPageId={activePageOption?.id} pageMenuLabel="App pages" onSelectPage={(nextId) => { const found = p.pages?.find((item) => item.id === nextId); currentPage = found?.id ?? nextId; p.onSelectPage?.(nextId); }} platforms={p.platforms} selectedPlatformId={activePlatform?.id ?? null} screenSize={barScreenSize} {platformMenuOpen} {labelsOn} onTogglePlatformMenu={(next) => (platformMenuOpen = next)} onSelectPlatform={(next) => { localPlatformId = next; p.onPlatformChange?.(next); }} onSelectScreenSize={(next) => { selectedSize = next; controls.size = next === 'auto' ? null : next; }} onToggleLabels={(next) => { labelsOn = next; if (next) commentMode = false; }} showCompare={Boolean(activeEnv)} {comparing} onToggleCompare={() => { comparing = !comparing; comparison = undefined; commentMode = false; }} showComments={Boolean(review)} {commentsOpen} commentCount={review?.messages.length ?? 0} onToggleComments={() => { commentsOpen = !commentsOpen; commentMode = commentsOpen && !labelsOn; }} />
		<PreviewMetaStrip subject={p.pageName || p.projectName || 'App'} platformName={activePlatform?.name ?? null} commit={p.commit} commitState={p.commitState} build={p.build} buildProgress={p.buildProgress} test={p.test} commitLine={p.commitLine} buildLine={p.buildLine} showCompare={!comparing} onComparePage={p.onComparePage} />
		{#if !p.error && p.environments.length > 0}<BrowserBar environments={p.environments} selectedEnvironmentId={activeEnv?.id} openCommentsByEnvironment={openCounts} allowedHosts={p.allowedHosts} loading={p.loading} onPickEnvironment={pickEnv} onReload={reload} />{/if}
	</hx-div>
	<hx-div class="ap-body">
		{#if p.error}<EmptyMessage kind="error" text={p.error} retry={reload} />
		{:else if p.loading && !p.environments.length}<EmptyMessage kind="loading" text="Loading environments…" />
		{:else if !p.environments.length}<EmptyMessage text="No environments configured for this project." />
		{:else}
			<hx-div class="ap-layout" class:ap-with-comments={commentsOpen}>
				{#snippet app(motion?: PreviewMotion, onMotion?: (value: PreviewMotion) => void)}
					<AppWindow {motion} {onMotion} projectId={p.projectId} projectName={p.projectName} environment={activeEnv} allowedHosts={p.allowedHosts} {screenSize} commentMode={commentMode && !labelsOn} {labelsOn} platform={activePlatform} partPlacements={p.partPlacements} pageName={p.pageName} pageFactory={p.pageFactory} urlHost={p.urlHost} endpoints={p.endpoints} openInSecureBrowser={p.openInSecureBrowser} loading={p.loading} {currentPage} parts={p.parts} onPageChange={(pg) => (currentPage = pg)} onPartTap={p.onPartTap} onPartSelect={(sel) => { if (!activeEnv || sel.environmentId !== activeEnv.id) return; selectedPart = sel; commentsOpen = true; notice = `Picked ${sel.label ?? sel.part} in ${activeEnv.name}.`; }} onStartEnvironment={p.onStartEnvironment} onOpenSecureBrowser={p.onOpenSecureBrowser} onRetry={reload} />
				{/snippet}
				{#if comparing && activeEnv}
					{#key activeEnv.id + activeEnv.version}
						<ComparePreview lastUsed={{ read: readLastComparison, record: recordLastComparison }} activeCommentId={controls.activeComparison[scopeKey]} projectId={p.projectId} projectName={p.projectName} rightKey={`e:${activeEnv.id}`} allowedHosts={p.allowedHosts} size={screenSize} bind:stored commentMode={commentMode && !labelsOn} {labelsOn} platform={activePlatform} partPlacements={p.partPlacements} urlHost={p.urlHost} endpoints={p.endpoints} onPartTap={p.onPartTap} onComment={(value, version, page) => { commentsOpen = true; comparison = { note: value, version, page }; commentMode = value.endsWith('whole page'); selectedPart = null; replying = undefined; }}>
							{#snippet children(motion, report)}{@render app(motion, report)}{/snippet}
						</ComparePreview>
					{/key}
				{:else}{@render app()}{/if}
				{#if commentsOpen && review}
					<hx-aside class="oh-group" aria-label="Environment comments">
						<hx-div class="ap-head"><hx-h2>Comments</hx-h2>{#if activeEnv}<StatusLabel state={environmentBadge(activeEnv).state} label={`${activeEnv.name} · ${activeEnv.version || 'unversioned'}`} />{/if}</hx-div>
						{#if selectedPart?.environmentId === activeEnv?.id}<hx-p class="ap-picked">Target: {selectedPart.label ?? selectedPart.part}</hx-p>{/if}
						{#if context}<hx-p class="ap-picked">{context}</hx-p>{/if}
						<CommentList {review} bind:replying bind:draft={() => controls.drafts[scopeKey] ?? '', (text) => controls.edit(scopeKey, text)} sending={controls.sending} sendToSession={!!context} send={submitDraft} />
					</hx-aside>
				{/if}
			</hx-div>
		{/if}
	</hx-div>
	{#if p.inspectedPart}<PartInspectorSheet part={p.inspectedPart} platformName={activePlatform?.name ?? null} onClose={p.onCloseInspector} onOpenHistory={p.onOpenPartHistory} onGoToPage={p.onGoToPartPage} />{/if}
	{#if notice}<UndoMessage message={notice} undo={controls.previousEnvId ? () => controls.undo(pickEnv) : undefined} />{/if}
</hx-section>
