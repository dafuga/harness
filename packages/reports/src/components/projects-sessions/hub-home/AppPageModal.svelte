<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import { loadLastEnvironments, rememberEnvironment } from '../../../../../hub/src/lib/factories/AppsFactory.last';
	import { previewFetcher, usePreview, pageFetch } from '$reports/lib/projects-sessions/hub-home/nativeProjectPreview';
	import { readProjectAppComments, readProjectApps, submitProjectAppComment } from '$reports/lib/projects-sessions/hub-home/appViewerAdapter';
	import type { AppCommentsReader, AppCommentWriter, AppViewerReader } from '$reports/lib/projects-sessions/hub-home/appViewerAdapter.types';
	import AppPage from './AppPage.svelte';
	import type { AppCommentSubmission, AppEnvironmentComments } from './AppPage.types';
	import type { AppEnvironmentItem } from './BrowserBar.types';
	import type { BuildBadgeData, BuildProgressData, CommitStateInfo, CommitSummary } from './commitBuild.types';
	import type { PreviewPlatformOption } from './previewHeader.types';
	import type { TestStatusData } from './testRun.types';
	import { loadPreviewBuilt, type PreviewBuiltSummary } from './previewBuiltRead';
	import { loadPreviewPlatforms } from './previewPageReads';

	let {
		projectId, projectName, allowedHosts,
		readApps = readProjectApps, readComments = readProjectAppComments, submitComment = submitProjectAppComment,
		initialOpen = false, onClose, commit, commitState, build, buildProgress, test, pageName, platforms
	}: {
		projectId: string; projectName: string; allowedHosts?: readonly string[];
		readApps?: AppViewerReader; readComments?: AppCommentsReader; submitComment?: AppCommentWriter;
		initialOpen?: boolean; onClose?: () => void;
		commit?: CommitSummary | null; commitState?: CommitStateInfo | null;
		build?: BuildBadgeData | null; buildProgress?: BuildProgressData | null;
		test?: TestStatusData | null; pageName?: string; platforms?: readonly PreviewPlatformOption[];
	} = $props();

	let dialogEl = $state<HTMLDialogElement>();
	const bridges = usePreview();
	const browserRead = pageFetch('app');
	const fetcher = $derived(previewFetcher(bridges(), projectId) ?? browserRead);
	let openOverride = $state<boolean | null>(null);
	const isOpen = $derived(openOverride ?? initialOpen);
	let loaded = $state(false);
	let loading = $state(false);
	let error = $state<string | null>(null);
	let environments = $state<readonly AppEnvironmentItem[]>([]);
	let selectedEnvId = $state<string | null>(null);
	let revision = $state<string | null>(null);
	let commentsByEnvironment = $state<Readonly<Record<string, AppEnvironmentComments>>>({});
	let commentsAuthorized = $state(false);
	let openInSecureBrowser = $state(false);
	let loadedBuilt = $state<PreviewBuiltSummary | null>(null);
	let loadedPlatforms = $state<readonly PreviewPlatformOption[]>([]);
	const effectivePlatforms = $derived(platforms?.length ? platforms : loadedPlatforms);
	let seq = 0;
	let commentSeq = 0;

	async function loadComments(env: AppEnvironmentItem, appRevision: string | null) {
		const cid = ++commentSeq;
		const res = await readComments({ fetcher, projectId, environment: env, revision: env.revision ?? appRevision, allowedHosts });
		if (cid !== commentSeq) return;
		commentsByEnvironment = { [env.id]: res.comments };
		commentsAuthorized = res.ok && res.comments.canComment === true;
	}

	async function load(preferredEnvironment?: string | null) {
		const id = ++seq;
		commentSeq++;
		loading = true;
		error = null;
		commentsByEnvironment = {};
		commentsAuthorized = false;
		const lastUsedStore = loadLastEnvironments(() => localStorage);
		const res = await readApps({ fetcher, projectId, projectName, allowedHosts, preferredEnvironment, lastUsedStore });
		if (id !== seq) return;
		loading = false;
		loaded = true;
		if (!res.ok) {
			environments = []; selectedEnvId = null; revision = null; openInSecureBrowser = false; error = res.message;
			return;
		}
		environments = res.environments;
		selectedEnvId = res.selectedEnvironmentId;
		revision = res.revision;
		openInSecureBrowser = res.openInSecureBrowser;
		if (preferredEnvironment && selectedEnvId && res.projectId === projectId) {
			rememberEnvironment(projectId, selectedEnvId, res.revision, () => localStorage);
		}
		const active = res.environments.find((e) => e.id === res.selectedEnvironmentId) ?? res.environments[0] ?? null;
		if (active) await loadComments(active, res.revision);
	}

	async function handleSubmitComment(submission: AppCommentSubmission): Promise<'shared'> {
		const active = environments.find((e) => e.id === submission.environmentId) ?? null;
		if (!commentsAuthorized || !active || submission.projectId !== projectId || active.version !== submission.version) {
			throw new Error('Comments are read-only for this environment.');
		}
		const opProject = projectId;
		const opEnvId = active.id;
		const opSeq = commentSeq;
		const receipt = await submitComment({ fetcher, submission, environment: active, revision: active.revision ?? revision, allowedHosts });
		const readback = await readComments({ fetcher, projectId: opProject, environment: active, revision: receipt.revision, allowedHosts });
		const confirmed = readback.ok && readback.comments.messages.some((msg) => msg.id === receipt.commentId && msg.threadId === receipt.threadId);
		if (!confirmed) throw new Error('Comment receipt could not be verified.');
		if (projectId === opProject && selectedEnvId === opEnvId && commentSeq === opSeq) {
			commentsByEnvironment = { [active.id]: readback.comments };
			commentsAuthorized = readback.comments.canComment === true;
		}
		return 'shared';
	}

	function close() {
		seq++; commentSeq++;
		openOverride = false; loaded = false; loading = false; error = null;
		environments = []; selectedEnvId = null; revision = null;
		commentsByEnvironment = {}; commentsAuthorized = false; openInSecureBrowser = false;
		loadedBuilt = null;
		loadedPlatforms = [];
		onClose?.();
	}

	$effect(() => { if (isOpen && dialogEl && !dialogEl.open) dialogEl.showModal(); });
	$effect(() => {
		void projectId; void allowedHosts;
		if (!isOpen) return;
		void load();
		let active = true;
		if (!platforms?.length && fetcher) {
			void loadPreviewPlatforms(projectId, fetcher).then((items) => {
				if (active) loadedPlatforms = items;
			});
		}
		if ((!commit || !buildProgress || !test) && browserRead) {
			void loadPreviewBuilt(projectId, pageName, browserRead).then((summary) => {
				if (active) loadedBuilt = summary;
			});
		}
		return () => { active = false; seq++; commentSeq++; };
	});
</script>

<hx-button type="button" class="po-action hh-primary" data-action="open-app" onclick={() => (openOverride = true)}>
	<hx-svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true">
		<hx-svg-path d="M5 4.5H19Q21 4.5 21 6.5V14.5Q21 16.5 19 16.5H5Q3 16.5 3 14.5V6.5Q3 4.5 5 4.5M9 20h6M12 16.5V20" />
	</hx-svg>Open app
</hx-button>
{#if isOpen}
	<hx-dialog class="app-viewer-dialog" bind:this={dialogEl} aria-label={projectName} onclose={close}>
		<AppPage {projectId} {projectName} {environments} initialEnvironmentId={selectedEnvId} {allowedHosts} {commentsByEnvironment} loading={loading || !loaded} {error} {openInSecureBrowser} commit={commit ?? loadedBuilt?.commit} commitState={commitState ?? loadedBuilt?.commitState} build={build ?? loadedBuilt?.build} buildProgress={buildProgress ?? loadedBuilt?.buildProgress} test={test ?? loadedBuilt?.test} pageName={projectId === 'harness' || pageName !== 'Projects' ? pageName : undefined} platforms={effectivePlatforms} onBack={() => (dialogEl?.open ? dialogEl.close() : close())} onPickEnvironment={(envId) => void load(envId)} onReload={(envId) => void load(envId)} onSubmitComment={commentsAuthorized ? handleSubmitComment : undefined} />
	</hx-dialog>
{/if}
