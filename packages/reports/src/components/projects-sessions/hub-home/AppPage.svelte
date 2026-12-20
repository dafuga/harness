<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import {
		buildAppReview,
		computeOpenCommentCounts,
		makeCommentSender,
		resolveScopedComments,
		runCommentSubmit,
		SCREEN_SIZE_OPTIONS
	} from './AppPage';
	import type { AppPageProps } from './AppPage.types';
	import type { AppPartSelection, AppScreenSize } from './AppWindow.types';
	import AppWindow from './AppWindow.svelte';
	import { environmentBadge } from './BrowserBar';
	import BrowserBar from './BrowserBar.svelte';
	import CommentList from './CommentList.svelte';
	import EmptyMessage from './EmptyMessage.svelte';
	import PageHeader from './PageHeader.svelte';
	import SettingRow from './SettingRow.svelte';
	import StatusLabel from './StatusLabel.svelte';
	import UndoMessage from './UndoMessage.svelte';
	import '$reports/lib/styles/hub-home/opus-home.css';

	let p: AppPageProps = $props();
	let selectedEnvId = $state<string | null>(null);
	let previousEnvId = $state<string | null>(null);
	let screenSizeOverride = $state<AppScreenSize | null>(null);
	let commentMode = $state(false);
	let commentsOpen = $state(true);
	let showSettings = $state(false);
	let replying = $state<string>();
	let selectedPart = $state<AppPartSelection | null>(null);
	let currentPage = $state('');
	let sending = $state(false);
	let notice = $state('');
	let draftsByScope = $state<Record<string, string>>({});
	let lastProjectId: string | null = null;
	$effect(() => {
		const nextProjectId = p.projectId;
		if (lastProjectId === null) {
			lastProjectId = nextProjectId;
			return;
		}
		if (nextProjectId === lastProjectId) return;
		lastProjectId = nextProjectId;
		selectedEnvId = previousEnvId = screenSizeOverride = selectedPart = null;
		replying = undefined;
		currentPage = notice = '';
	});

	const screenSize = $derived<AppScreenSize>(
		screenSizeOverride ?? p.initialScreenSize ?? 'desktop'
	);
	const effectiveEnvId = $derived(selectedEnvId ?? p.initialEnvironmentId ?? null);
	const commentsMap = $derived(p.commentsByEnvironment ?? {});
	const activeEnv = $derived(
		p.environments.find((e) => e.id === effectiveEnvId) ?? p.environments[0] ?? null
	);
	const scopeKey = $derived(activeEnv ? `${p.projectId}::${activeEnv.id}` : '');
	const openCounts = $derived(computeOpenCommentCounts(p.environments, commentsMap));
	const scoped = $derived(resolveScopedComments(activeEnv, commentsMap));
	const draft = $derived(scopeKey ? (draftsByScope[scopeKey] ?? '') : '');
	const sender = $derived(
		makeCommentSender(p.onSubmitComment, () => ({
			projectId: p.projectId,
			env: activeEnv,
			selectedPart,
			currentPage
		}))
	);
	const review = $derived(buildAppReview(activeEnv, scoped, sender));
	const reload = $derived(p.onReload ? () => void p.onReload?.(activeEnv?.id) : undefined);

	const setDraft = (v: string) => {
		if (scopeKey) draftsByScope = { ...draftsByScope, [scopeKey]: v };
	};
	function pickEnv(nextId: string) {
		const target = p.environments.find((env) => env.id === nextId);
		if (!target) return;
		if (activeEnv && activeEnv.id !== nextId) previousEnvId = activeEnv.id;
		selectedEnvId = nextId;
		replying = undefined;
		selectedPart = null;
		currentPage = '';
		notice = `Switched to ${target.name}.`;
		p.onPickEnvironment?.(nextId);
	}
	async function submitDraft() {
		if (!draft.trim() || sending || !review?.comment || !scopeKey) return;
		sending = true;
		const res = await runCommentSubmit(review.comment, draft, replying);
		sending = false;
		if (res.ok) {
			draftsByScope = { ...draftsByScope, [scopeKey]: '' };
			replying = undefined;
			selectedPart = null;
		}
		if (res.notice) notice = res.notice;
	}
	function undoSwitch() {
		const prev = previousEnvId;
		previousEnvId = null;
		if (prev) pickEnv(prev);
		previousEnvId = null;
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
	<PageHeader
		title={p.projectName?.trim() || 'App'}
		summary="Inspect each environment and leave scoped comments."
	>
		<hx-div class="ap-actions">
			<hx-button
				type="button"
				class="ap-toggle"
				aria-expanded={showSettings}
				onclick={() => (showSettings = !showSettings)}>View options</hx-button
			>
			<hx-button
				type="button"
				class="ap-toggle"
				aria-expanded={commentsOpen}
				onclick={() => (commentsOpen = !commentsOpen)}
				>Comments ({review?.messages.length ?? 0})</hx-button
			>
		</hx-div>
	</PageHeader>
	{#if showSettings}
		<hx-section class="oh-group" aria-label="Viewer options">
			<SettingRow
				name="Comment mode"
				help="Pick a part inside this environment to attach a comment."
				value={commentMode}
				changed={(v) => (commentMode = v === true)}
			/>
			<SettingRow
				name="Screen size"
				help="Preview width inside the viewer."
				value={screenSize}
				options={SCREEN_SIZE_OPTIONS}
				changed={(v) => (screenSizeOverride = v === 'phone' || v === 'tablet' ? v : 'desktop')}
			/>
		</hx-section>
	{/if}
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
			<AppWindow
				projectId={p.projectId}
				environment={activeEnv}
				allowedHosts={p.allowedHosts}
				{screenSize}
				{commentMode}
				openInSecureBrowser={p.openInSecureBrowser}
				loading={p.loading}
				{currentPage}
				parts={p.parts}
				onPageChange={(pg) => (currentPage = pg)}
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
					<CommentList
						{review}
						bind:replying
						bind:draft={() => draft, setDraft}
						{sending}
						send={submitDraft}
					/>
				</hx-aside>
			{/if}
		</hx-div>
	{/if}
	{#if notice}<UndoMessage message={notice} undo={previousEnvId ? undoSwitch : undefined} />{/if}
</hx-section>
