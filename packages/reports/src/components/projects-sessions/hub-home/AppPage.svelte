<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import ComparePreview from './ComparePreview.svelte';
	import type { CompareLastUsedStore } from '$reports/lib/projects-sessions/hub-home/CompareFactory.types';
	import type { PreviewMotion } from './AppWindow.types';
	let stored = $state.raw<CompareLastUsedStore>({});
	let comparing = $state(false);
	let comparison = $state<{ note: string; version: string; page: string }>();

	import { computeOpenCommentCounts, SCREEN_SIZE_OPTIONS } from './AppPage';
	import type { AppPageProps } from './AppPage.types';
	import type { AppPartSelection, AppScreenSize } from './AppWindow.types';
	import AppWindow from './AppWindow.svelte';
	import { environmentBadge } from './BrowserBar';
	import BrowserBar from './BrowserBar.svelte';
	import CommentList from './CommentList.svelte';
	import EmptyMessage from './EmptyMessage.svelte';
	import PageHeader from './PageHeader.svelte';

	import StatusLabel from './StatusLabel.svelte';
	import UndoMessage from './UndoMessage.svelte';
	import LabelOverlayToggle from './LabelOverlayToggle.svelte';
	import PartInspectorSheet from './PartInspectorSheet.svelte';
	import PlatformPicker from './PlatformPicker.svelte';
	import PreviewMetaStrip from './PreviewMetaStrip.svelte';
	import { platformEffectiveScreenSize } from './previewPlatform';
	import '$reports/lib/styles/hub-home/opus-home.css';

	let p: AppPageProps = $props();
	import { AppPageControls } from './appPageControls.svelte';
	const controls = new AppPageControls();

	let commentMode = $state(false);
	let commentsOpen = $state(true);
	let labelsOn = $state(false);
	let platformMenuOpen = $state(false);
	let localPlatformId = $state<string | null>(null);
	const activePlatformId = $derived(
		p.selectedPlatformId !== undefined ? p.selectedPlatformId : localPlatformId
	);
	const activePlatform = $derived(
		p.platforms?.find((item) => item.id === activePlatformId && !item.disabled) ?? null
	);

	let replying = $state<string>();
	const context = $derived(replying ? '' : (comparison?.note ?? ''));
	let selectedPart = $state<AppPartSelection | null>(null);
	let currentPage = $state('');

	let notice = $state('');

	$effect(() => {
		if (controls.reset(p.projectId)) {
			selectedPart = null;
			replying = undefined;
			currentPage = notice = '';
			comparison = undefined;
			comparing = false;
		}
	});
	const screenSize = $derived<AppScreenSize>(
		platformEffectiveScreenSize(
			controls.size ?? p.initialScreenSize ?? 'desktop',
			activePlatform?.id
		) as AppScreenSize
	);
	const activeEnv = $derived(controls.active(p));
	const scopeKey = $derived(
		activeEnv ? `${p.projectId}::${activeEnv.id}::${activeEnv.version}` : ''
	);
	const openCounts = $derived(
		computeOpenCommentCounts(p.environments, p.commentsByEnvironment ?? {})
	);
	const review = $derived(controls.review(p, activeEnv, selectedPart, { currentPage, comparison }));
	$effect(() => {
		if (scopeKey) controls.initialize(scopeKey);
	});
	const reload = $derived(p.onReload ? () => void p.onReload?.(activeEnv?.id) : undefined);
	function pickEnv(nextId: string) {
		if (!controls.pick(p, activeEnv, nextId)) return;
		currentPage = '';
		comparison = undefined;
		replying = undefined;
		selectedPart = null;
	}
	async function submitDraft() {
		const scope = scopeKey;
		const result = await controls.submit(
			review?.comment,
			scope,
			replying ? undefined : comparison,
			replying
		);
		if (scope !== scopeKey || !result) return;
		if (result.ok) {
			comparison = undefined;
			commentMode = false;
			replying = undefined;
			selectedPart = null;
		}
		notice = result.notice;
	}
	import './AppPage.css';
</script>

<hx-section
	class="oh-page"
	data-part="AppPage"
	data-harness-component="app-page"
	data-project-id={p.projectId}
	aria-label="App environment viewer"
>
	<PageHeader title={p.projectName?.trim() || 'App'}>
		<hx-div class="ap-actions" class:ap-has-platform={Boolean(p.platforms?.length)}>
			{#if p.platforms?.length}
				<PlatformPicker
					projectName={p.projectName?.trim() || 'App'}
					platforms={p.platforms}
					selectedPlatformId={activePlatform?.id ?? null}
					{screenSize}
					open={platformMenuOpen}
					onToggleOpen={(next) => (platformMenuOpen = next)}
					onSelectPlatform={(next) => {
						localPlatformId = next;
						p.onPlatformChange?.(next);
					}}
					onSelectScreenSize={(next) => {
						if (next !== 'auto') controls.size = next;
					}}
				/>
			{/if}
			<LabelOverlayToggle
				{labelsOn}
				onToggle={(next) => {
					labelsOn = next;
					if (next) commentMode = false;
				}}
			/>
			{#if activeEnv}<hx-button
					type="button"
					class="ap-toggle"
					aria-label="Compare two versions"
					aria-pressed={comparing}
					onclick={() => {
						comparing = !comparing;
						comparison = undefined;
						commentMode = false;
					}}>Compare</hx-button
				>{/if}
			<hx-select
				class="ap-toggle ap-size"
				aria-label="Screen size"
				value={screenSize}
				onchange={(event) => (controls.size = event.currentTarget.value as AppScreenSize)}
			>
				{#each SCREEN_SIZE_OPTIONS as option}<hx-option value={option.value}
						>{option.label}</hx-option
					>{/each}
			</hx-select>
			<hx-button
				type="button"
				class="ap-toggle"
				aria-expanded={commentsOpen}
				onclick={() => {
					commentsOpen = !commentsOpen;
					commentMode = commentsOpen && !labelsOn;
				}}>Comments ({review?.messages.length ?? 0})</hx-button
			>
		</hx-div>
	</PageHeader>
	<PreviewMetaStrip
		subject={p.pageName || p.projectName || 'App'}
		platformName={activePlatform?.name ?? null}
		commit={p.commit}
		build={p.build}
		commitLine={p.commitLine}
		buildLine={p.buildLine}
		showCompare={!comparing}
		onComparePage={p.onComparePage}
	/>
	{#if p.error}<EmptyMessage kind="error" text={p.error} retry={reload} />
	{:else if p.loading && !p.environments.length}<EmptyMessage
			kind="loading"
			text="Loading environments…"
		/>
	{:else if !p.environments.length}<EmptyMessage
			text="No environments configured for this project."
		/>
	{:else}
		<BrowserBar
			environments={p.environments}
			selectedEnvironmentId={activeEnv?.id}
			openCommentsByEnvironment={openCounts}
			allowedHosts={p.allowedHosts}
			loading={p.loading}
			onPickEnvironment={pickEnv}
			onReload={reload}
		/>
		<hx-div class="ap-layout" class:ap-with-comments={commentsOpen}>
			{#snippet app(motion?: PreviewMotion, onMotion?: (value: PreviewMotion) => void)}<AppWindow
					{motion}
					{onMotion}
					projectId={p.projectId}
					projectName={p.projectName}
					environment={activeEnv}
					allowedHosts={p.allowedHosts}
					{screenSize}
					commentMode={commentMode && !labelsOn}
					{labelsOn}
					platform={activePlatform}
					partPlacements={p.partPlacements}
					pageName={p.pageName}
					pageFactory={p.pageFactory}
					urlHost={p.urlHost}
					endpoints={p.endpoints}
					openInSecureBrowser={p.openInSecureBrowser}
					loading={p.loading}
					{currentPage}
					parts={p.parts}
					onPageChange={(pg) => (currentPage = pg)}
					onPartTap={p.onPartTap}
					onPartSelect={(sel) => {
						if (!activeEnv || sel.environmentId !== activeEnv.id) return;
						selectedPart = sel;
						commentsOpen = true;
						notice = `Picked ${sel.label ?? sel.part} in ${activeEnv.name}.`;
					}}
					onStartEnvironment={p.onStartEnvironment}
					onOpenSecureBrowser={p.onOpenSecureBrowser}
					onRetry={reload}
				/>
			{/snippet}
			{#if comparing && activeEnv}
				{#key activeEnv.id + activeEnv.version}
					<ComparePreview
						activeCommentId={controls.activeComparison[scopeKey]}
						projectId={p.projectId}
						projectName={p.projectName}
						rightKey={`e:${activeEnv.id}`}
						allowedHosts={p.allowedHosts}
						size={screenSize}
						bind:stored
						commentMode={commentMode && !labelsOn}
						{labelsOn}
						platform={activePlatform}
						partPlacements={p.partPlacements}
						urlHost={p.urlHost}
						endpoints={p.endpoints}
						onPartTap={p.onPartTap}
						onComment={(value, version, page) => {
							commentsOpen = true;
							comparison = { note: value, version, page };
							commentMode = value.endsWith('whole page');
							selectedPart = null;
							replying = undefined;
						}}
					>
						{#snippet children(motion, report)}{@render app(motion, report)}{/snippet}
					</ComparePreview>
				{/key}
			{:else}{@render app()}{/if}
			{#if commentsOpen && review}
				<hx-aside class="oh-group" aria-label="Environment comments">
					<hx-div class="ap-head">
						<hx-h2>Comments</hx-h2>
						{#if activeEnv}<StatusLabel
								state={environmentBadge(activeEnv).state}
								label={`${activeEnv.name} · ${activeEnv.version || 'unversioned'}`}
							/>{/if}
					</hx-div>
					{#if selectedPart?.environmentId === activeEnv?.id}<hx-p class="ap-picked"
							>Target: {selectedPart.label ?? selectedPart.part}</hx-p
						>{/if}
					{#if context}<hx-p class="ap-picked">{context}</hx-p>{/if}<CommentList
						{review}
						bind:replying
						bind:draft={controls.drafts[scopeKey]}
						sending={controls.sending}
						sendToSession={!!context}
						send={submitDraft}
					/>
				</hx-aside>
			{/if}
		</hx-div>
	{/if}
	{#if p.inspectedPart}
		<PartInspectorSheet
			part={p.inspectedPart}
			platformName={activePlatform?.name ?? null}
			onClose={p.onCloseInspector}
			onOpenHistory={p.onOpenPartHistory}
			onGoToPage={p.onGoToPartPage}
		/>
	{/if}
	{#if notice}<UndoMessage
			message={notice}
			undo={controls.previousEnvId ? () => controls.undo(pickEnv) : undefined}
		/>{/if}
</hx-section>
