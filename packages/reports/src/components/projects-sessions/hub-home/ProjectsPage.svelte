<!-- @harness-tier organism -->
<!-- @harness-atoms ../../shared-primitives/atoms -->
<script lang="ts">
	import { untrack } from 'svelte';
	import { readNativeCatalog } from '$reports/lib/projects-sessions/hub-home/nativeProjectCatalog';
	import { providePreview, previewFetcher, pageFetch } from '$reports/lib/projects-sessions/hub-home/nativeProjectPreview';
	import * as platforms from '$reports/lib/projects-sessions/hub-home/PlatformsFactory';
	import * as contracts from '$reports/lib/projects-sessions/hub-home/pageContracts';
	import * as PF from '$reports/lib/projects-sessions/hub-home/ProjectsFactory';
	import { initialProjectPlans } from '$reports/lib/projects-sessions/hub-home/PlansFactory';
	import { formatProjectName } from '$reports/lib/projects-sessions/hub-home/projectDisplayName';
	import { resolveAppViewerCommit } from '$reports/lib/projects-sessions/hub-home/projectCommitBuildLoader';
	import * as PO from '$reports/lib/projects-sessions/hub-home/projectOverviewData';
	import { snapshotCodeItems } from '$reports/lib/projects-sessions/hub-home/projectCodeData';
	import { PrototypesFactory } from '$reports/lib/projects-sessions/hub-home/PrototypesFactory';
	import * as reviews from '$reports/lib/projects-sessions/hub-home/prototypeReview';
	import type { Selection, PrototypeImportSummary } from '$reports/lib/projects-sessions/hub-home/prototypeReview.types';
	import '$reports/lib/styles/hub-home/opus-home.css';
	import '$reports/lib/styles/hub-home/page-contracts.css';
	import type { ProjectsPageProps } from './hubHomeView.types';
	import AppPageModal from './AppPageModal.svelte';
	import BuildProgress from './BuildProgress.svelte';
	import EmptyMessage from './EmptyMessage.svelte';
	import OpenBranches from './OpenBranches.svelte';
	import PartCard from './PartCard.svelte';
	import PartDetailSheet from './PartDetailSheet.svelte';
	import PlansBeingBuilt from './PlansBeingBuilt.svelte';
	import PlatformsPage from './PlatformsPage.svelte';
	import ProjectCodeTab from './ProjectCodeTab.svelte';
	import ProjectMetricsTiles from './ProjectMetricsTiles.svelte';
	import ProjectModulesTab from './ProjectModulesTab.svelte';
	import ProjectOverviewTab from './ProjectOverviewTab.svelte';
	import ProjectPartsToolbar from './ProjectPartsToolbar.svelte';
	import ProjectsPageSkeleton from './ProjectsPageSkeleton.svelte';
	import PrototypePage from './PrototypePage.svelte';
	import { ProjectsCommitBuildController } from './projectsCommitBuild.svelte';

	let { view, commitBuild, commitBuildFetch, readProject, readExplorer, readApps, trustedAppHosts, prototypeLivePages }: ProjectsPageProps = $props();
	providePreview(() => view.native);
	const proto = new PrototypesFactory(pageFetch('prototype'));
 const platformFetch = pageFetch('platforms');
	const liveBuild = new ProjectsCommitBuildController();
	let imported = $state.raw<PrototypeImportSummary[]>([]);
	const nativeRequest = $derived(view.native?.prototypeRequest);
	const canList = $derived(view.native ? !!nativeRequest : view.owner);
	$effect(() => reviews.observeImports(proto, canList, nativeRequest, (rows) => (imported = rows)));
	let capture = $state.raw<PF.ProjectPart>();
	let selection = $state<Selection>();
	let detailPart = $state.raw<PF.ProjectPart>();
	let detailOrigin = $state<HTMLElement>();
	let chosen = $state<string>();
	let tab = $state<PF.ProjectTab>('Pages');
	let query = $state('');
	let explorerData = $state<PF.ProjectCatalogData | null>(null);
	const explorer = $derived(explorerData?.parts ?? null);
	let failed = $state(false);
	let retry = $state(0);
	let onlyWork = $state(false);
	let filter = $state<contracts.PageFilter>();
	const reader = $derived(view.native ? view.native.review : (target: Selection)=>reviews.readPrototype(target,proto));
	const nativeCatalog = $derived(view.native?.projectPreviewRequest);
	const initialPlans = $derived(initialProjectPlans(imported));
	const choices = $derived(PF.projectChoices(view, !!(readExplorer || nativeCatalog), initialPlans));
	const current = $derived(choices.find((row) => row.key === chosen) ?? choices[0]);
	const plan = $derived(current?.initial);
	const selected = $derived(current?.project);
	const tracker = $derived(current?.tracker);
	const snapshot = $derived(selected ? view.projectSnapshots[selected.id] : undefined);
	const parts = $derived.by(() => {
		if (plan) return null;
		if (selected) return snapshot ? PF.catalogParts(snapshot) : null;
		return tracker ? null : explorer;
	});
	const activeTab = $derived<PF.ProjectTab>(!parts?.length && (tracker || plan) && tab !== 'Platforms' ? 'Overview' : tab);
	const category = $derived<PF.ProjectPart['category']>(activeTab === 'Components' || activeTab === 'Factories' ? activeTab : 'Pages');
	const isCatalog = $derived(current?.key === 'catalog');
	const codeItems = $derived(selected ? snapshotCodeItems(snapshot) : (explorerData?.code ?? []));
	const appId = $derived(selected?.id ?? (isCatalog && view.owner ? 'harness' : undefined));
	const work = $derived(isCatalog && view.owner && view.trackerConnected ? PF.projectPartWork(view.projectDirectory) : undefined);
	const tagged = $derived(PF.partsWithWork(parts ?? [], work));
	const projectId = $derived(appId ?? plan?.prototype.project ?? tracker?.name);
	let platform = $state<string>();
	let startingComment = $state(false);
	let info = $state.raw<{ list: platforms.Platform[]; rows: platforms.Placement[] }>();
	let unavailable = $state(false);
	let platformsRetry = $state(0);
	const needPlatforms = $derived(activeTab === 'Platforms' || !!detailPart);
	$effect(() => {
		const attempt = platformsRetry;
		const id = projectId;
		const data = tagged;
		let active = true;
		info = undefined;
		unavailable = false;
		if (!id || !needPlatforms) return;
		platforms.readPlatforms(id, previewFetcher(view.native, id) ?? platformFetch).then(async ({ platforms: list }) => {
			const rows = await platforms.projectPlatforms(list, data);
			if (active && attempt === platformsRetry) info = { list, rows };
		}).catch(() => { if (active && attempt === platformsRetry) unavailable = true; });
		return () => { active = false; };
	});
	function showPart(part: PF.ProjectPart, origin: HTMLElement, comment = false) {
		detailPart = part;
		detailOrigin = origin;
		startingComment = comment;
	}
	const count = $derived(tagged.filter((row) => row.category === category && row.work).length);
	const scoped = $derived(filter && category !== 'Pages' ? tagged.filter((row) => filter?.ids.includes(row.id)) : tagged);
	const visible = $derived(PF.filterParts(scoped, category, query, onlyWork && !!work));
	const projectName = $derived(formatProjectName(current?.label ?? selected?.name ?? tracker?.name) || 'Harness');
	const projectOverview = $derived(PO.buildProjectOverview(view, tracker?.name ?? projectName, tracker?.needsYou));
	const building = $derived(parts?.length ? PO.plansBeingBuilt(view.plans, projectName) : []);
	const summary = $derived(PO.projectSummaryText({ projectName, tab: activeTab, parts, tracker, platformCount: info?.list.filter(platforms.enabled).length }));
	const emptyText = $derived(PO.partsEmptyMessage(category, query, onlyWork && !!work));
	const placeholder = $derived(PO.partsPlaceholder({ view, selected, readExplorer: !!(readExplorer || nativeCatalog) }));
	const activeFetch = $derived(commitBuild ? undefined : commitBuildFetch);
	$effect(() => {
		liveBuild.start(activeFetch && isCatalog ? projectId : undefined, activeFetch);
		return () => liveBuild.stop();
	});
	const activeCommitBuild = $derived(commitBuild ?? liveBuild.withPlatforms(info?.rows));
	$effect(() => {
		if (!activeFetch || !isCatalog || !liveBuild.context) return;
		const base = activeTab === 'Platforms' ? (info?.rows.map((r) => r.part.id) ?? []) : visible.map((p) => p.id);
		const ids = base.includes('ProjectsPage') ? base : [...base, 'ProjectsPage'];
		liveBuild.hydrateParts(ids, activeFetch);
	});
	const detailMeta = $derived(detailPart ? activeCommitBuild?.parts?.[detailPart.id] : undefined);
	const appPartMeta = $derived(activeCommitBuild?.parts?.ProjectsPage);
	const appCommit = $derived(resolveAppViewerCommit(activeCommitBuild));
	const protoMeta = $derived((selection?.part ?? capture?.id) ? activeCommitBuild?.parts?.[selection?.part ?? capture?.id ?? ''] : undefined);
	function browse(id: string, nextTab: PF.ProjectPart['category'], search = '') {
		filter = contracts.pageFilter(id);
		query = search;
		tab = nextTab;
		onlyWork = false;
	}
	function openPartById(id: string) {
		const match = tagged.find((row) => row.id === id);
		detailPart = match;
		if (!match) query = id;
	}
	$effect(() => {
		const id = selected?.id;
		const attempt = retry;
		const grant = nativeCatalog;
		let active = true;
		failed = false;
		if (tracker || plan) return;
		untrack(() => (id ? readProject?.(id) : grant ? readNativeCatalog(grant) : readExplorer?.()))?.then(
			(result) => {
				if (!active || !result) return;
				if (Array.isArray(result)) explorerData = { parts: result };
				else if ('parts' in result && Array.isArray(result.parts)) explorerData = result;
			},
			() => { if (active && attempt === retry) failed = true; }
		);
		return () => { active = false; };
	});
	function reviewPart(part: PF.ProjectPart) {
		if (!selected && part.published) return () => (capture = explorer?.find((r) => r.published === part.published));
		const version = part.version;
		if (!selected || !snapshot || !reader || !version) return;
		const { branch, commit } = snapshot.revision;
		const { id: pid } = selected;
		return () => (selection = { projectId: pid, part: part.id, version, branch, commit });
	}
	function select(id: string) {
		capture = selection = detailPart = filter = undefined;
		platform = undefined;
		chosen = id;
		tab = 'Pages';
		query = '';
		onlyWork = false;
	}
</script>

<hx-section class="oh-page" aria-label="Projects" data-part="ProjectsPage" data-harness-component="projects-page">
	<hx-div class="proj-head">
		<hx-p class="proj-summary">{summary}</hx-p>
		{#if appId}{#key appId}<AppPageModal projectId={appId} {projectName} allowedHosts={trustedAppHosts?.[appId]} {readApps} commit={appCommit?.commit} commitState={appCommit?.stateInfo} build={appPartMeta?.build} buildProgress={activeCommitBuild?.projectProgress} pageName="Projects" />{/key}{/if}
	</hx-div>
	<hx-div class="strip" role="group" aria-label="Choose a project">
		{#each choices as row (row.key)}<hx-button type="button" aria-pressed={current === row} onclick={() => select(row.key)}>{row.label}</hx-button>{/each}
	</hx-div>
	{#if isCatalog && explorerData?.summary}<ProjectMetricsTiles summary={explorerData.summary} />{/if}
	{#if activeCommitBuild?.projectProgress}<BuildProgress data={activeCommitBuild.projectProgress} variant="card" />{/if}
	<PlansBeingBuilt plans={building} />
	{#if activeCommitBuild?.branches?.length}<OpenBranches branches={activeCommitBuild.branches} onOpen={(b) => { if (b.prNumber != null) activeCommitBuild?.onOpenPr?.(b.prNumber); }} />{/if}
	{#if parts?.length || projectId}<ProjectPartsToolbar {activeTab} {filter} workCount={work ? count : undefined} {onlyWork} showExtendedTabs={isCatalog} bind:query onTab={(next) => (tab = next)} onClearFilter={() => (filter = undefined)} onToggleWork={() => (onlyWork = !onlyWork)} />{/if}
	{#if activeTab === 'Platforms'}
		<PlatformsPage {projectId} commitBuild={activeCommitBuild} allowedHosts={projectId ? trustedAppHosts?.[projectId] : undefined} platforms={info?.list ?? []} rows={info?.rows ?? []} loading={!info && !unavailable && !!projectId} error={unavailable || !projectId ? 'Platforms unavailable.' : null} onRetry={() => platformsRetry++} bind:selected={platform} onOpen={showPart} />
	{:else if activeTab === 'Modules'}
		<ProjectModulesTab modules={explorerData?.modules} {query} />
	{:else if activeTab === 'Code'}
		<ProjectCodeTab items={codeItems} {query} />
	{:else if plan || activeTab === 'Overview'}
		<ProjectOverviewTab {projectName} overview={projectOverview} initial={plan} onPrototype={() => { if (plan) selection = PF.importSelection(current.key, plan.prototype); }} />
	{:else}
		{#if view.projectsFailed}<hx-p>Shared projects unavailable.</hx-p>{/if}
		{#if failed}<EmptyMessage kind="error" title="This page could not load" text={parts ? 'Showing the last available snapshot.' : 'Parts unavailable.'} retry={() => retry++} />{/if}
		{#if parts}
			{#if visible.length}
				<hx-div class="cards">{#each visible as part (part.id)}{@const meta = activeCommitBuild?.parts?.[part.id]}<PartCard {part} commit={meta?.commit} build={meta?.build} selected={detailPart?.id === part.id} onOpen={(trigger) => showPart(part, trigger)} />{/each}</hx-div>
			{:else}<EmptyMessage title={onlyWork ? 'No queued work' : query.trim() ? 'No matching parts' : `No ${category.toLowerCase()} yet`} text={emptyText} />{/if}
		{:else if !failed && placeholder.kind === 'loading'}<ProjectsPageSkeleton label={placeholder.text} />
		{:else if !failed}<EmptyMessage kind={placeholder.kind} title="No projects yet" text={placeholder.text} />{/if}
	{/if}
</hx-section>
{#each detailPart ? [detailPart] : [] as part (part.id)}
	<PartDetailSheet {part} showGroups={isCatalog} {projectId} {startingComment} allowedHosts={projectId ? trustedAppHosts?.[projectId] : undefined} platforms={info?.list.filter((p) => info?.rows.some((r) => r.part.id === part.id && r.on.includes(p.id))) ?? []} commit={detailMeta?.commit} build={detailMeta?.build} test={detailMeta?.test} testBreakdown={detailMeta?.testBreakdown} history={detailMeta?.history} historyCount={detailMeta?.historyCount} loadPartHistory={activeCommitBuild?.loadPartHistory} loadPartDiff={activeCommitBuild?.loadPartDiff} onOpenCompare={activeCommitBuild?.onOpenCompare} onOpenPr={activeCommitBuild?.onOpenPr} onOpenNearestMain={activeCommitBuild?.onOpenNearestMain} onPlatform={(id) => { detailPart = undefined; tab = 'Platforms'; platform = id; }} returnFocusTo={detailOrigin} onClose={() => { detailPart = undefined; startingComment = false; }} onBrowse={isCatalog ? browse : undefined} onOpenPart={openPartById} onReview={reviewPart(part)} />
{/each}
{#if plan && selection && selection.projectId === current.key && selection.commit === plan.prototype.revision}
	<PrototypePage {selection} livePages={prototypeLivePages} prototypeSlug={plan.prototype.project} allowedHosts={view.native?.projectPreviewHost ? [view.native.projectPreviewHost] : undefined} {nativeRequest} read={() => proto.readImport(plan.prototype.project, nativeRequest)} close={() => (selection = undefined)} commit={protoMeta?.commit?.commit} commitState={protoMeta?.commit?.stateInfo} build={protoMeta?.build} buildProgress={activeCommitBuild?.projectProgress} />
{:else if !tracker && !selected && capture?.published && explorer?.includes(capture)}
	{@const review = capture.published}
	<PrototypePage selection={reviews.publishedSelection(capture.id, review)} livePages={prototypeLivePages} read={async () => review} close={() => (capture = undefined)} commit={protoMeta?.commit?.commit} commitState={protoMeta?.commit?.stateInfo} build={protoMeta?.build} buildProgress={activeCommitBuild?.projectProgress} />
{:else if selection && reader && selected?.id === selection.projectId && snapshot?.revision.commit === selection.commit && snapshot.revision.branch === selection.branch}
	<PrototypePage {selection} livePages={prototypeLivePages} read={reader} close={() => (selection = undefined)} commit={protoMeta?.commit?.commit} commitState={protoMeta?.commit?.stateInfo} build={protoMeta?.build} buildProgress={activeCommitBuild?.projectProgress} />
{/if}
