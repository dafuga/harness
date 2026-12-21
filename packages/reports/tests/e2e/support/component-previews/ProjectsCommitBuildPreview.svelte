<script lang="ts">
	import PageHeader from '../../../../src/components/projects-sessions/hub-home/PageHeader.svelte';
	import PartCard from '../../../../src/components/projects-sessions/hub-home/PartCard.svelte';
	import PartDetailTabs from '../../../../src/components/projects-sessions/hub-home/PartDetailTabs.svelte';
	import PlatformsPage from '../../../../src/components/projects-sessions/hub-home/PlatformsPage.svelte';
	import ProjectsPage from '../../../../src/components/projects-sessions/hub-home/ProjectsPage.svelte';
	import type { HomeView } from '../../../../src/components/projects-sessions/hub-home/hubHomeView.types';
	import type { ProjectCommitBuildContext } from '../../../../src/components/projects-sessions/hub-home/partCommitBuild.types';
	import type { Platform, Placement } from '../../../../src/lib/projects-sessions/hub-home/PlatformsFactory';
	import type { ProjectPart } from '../../../../src/lib/projects-sessions/hub-home/ProjectsFactory';
	import '../../../../src/lib/styles/app-tokens.css';
	import '../../../../src/lib/styles/hub-home/opus-home.css';
	import '../../../../src/lib/styles/hub-home/page-contracts.css';
	import {
		catalogBuildBadges,
		catalogBuildProgressCard,
		catalogCommitStates,
		catalogCommits,
		catalogDiffRange,
		catalogDiffSingle
	} from './commitBuildFixtures';

	const noop = () => {};
	const branchInfo = catalogCommitStates.find((s) => s.stateInfo.state === 'branch')!;
	const behindInfo = catalogCommitStates.find((s) => s.stateInfo.state === 'behind')!;
	const mainInfo = catalogCommitStates.find((s) => s.stateInfo.state === 'main')!;

	const sampleParts: ProjectPart[] = [
		{ id: 'TasksPage', title: 'Tasks', category: 'Pages', status: 'Built', summary: 'Task board page.' },
		{ id: 'ProjectsPage', title: 'Projects', category: 'Pages', status: 'Built', summary: 'Projects overview.' },
		{ id: 'TaskCard', title: 'Task card', category: 'Components', status: 'Building', summary: 'Reusable task card.' }
	];

	const commitBuild: ProjectCommitBuildContext = {
		projectProgress: catalogBuildProgressCard,
		parts: {
			TasksPage: {
				commit: { commit: mainInfo.commit, stateInfo: mainInfo.stateInfo },
				build: { ...catalogBuildBadges[2], partId: 'TasksPage', canCompare: true },
				history: { commits: catalogCommits, currentSha: catalogCommits[0].sha },
				historyCount: catalogCommits.length
			},
			ProjectsPage: {
				commit: { commit: behindInfo.commit, stateInfo: behindInfo.stateInfo },
				build: { ...catalogBuildBadges[2], partId: 'ProjectsPage', matchPercent: 64 }
			},
			TaskCard: {
				commit: { commit: branchInfo.commit, stateInfo: branchInfo.stateInfo },
				build: { ...catalogBuildBadges[1], partId: 'TaskCard' },
				history: { commits: catalogCommits, currentSha: catalogCommits[0].sha },
				historyCount: catalogCommits.length
			},
			PartCard: {
				commit: { commit: behindInfo.commit, stateInfo: behindInfo.stateInfo },
				build: { ...catalogBuildBadges[3], partId: 'PartCard' }
			},
			QuotaFactory: {
				build: { ...catalogBuildBadges[0], partId: 'QuotaFactory' }
			}
		},
		platforms: {
			ios: { commit: { commit: branchInfo.commit, stateInfo: branchInfo.stateInfo }, build: { ...catalogBuildBadges[2], partId: 'ios', matchPercent: 82 } },
			web: { commit: { commit: mainInfo.commit, stateInfo: mainInfo.stateInfo }, build: { ...catalogBuildBadges[3], partId: 'web', matchPercent: 98 } }
		},
		loadPartDiff: async (_id, sha, fromSha) => (fromSha ? { ...catalogDiffRange, commit: { ...catalogDiffRange.commit, sha } } : { ...catalogDiffSingle, commit: { ...catalogDiffSingle.commit, sha } }),
		onOpenCompare: noop,
		onOpenPr: noop
	};

	const view: HomeView = {
		overview: null,
		agents: null,
		openAsks: [],
		reminders: null,
		controlled: [],
		plans: null,
		schedule: null,
		pastDue: [],
		quota: null,
		projects: null,
		projectsFailed: false,
		projectDirectory: [{ name: 'BuildFlexity', state: 'quiet', needsYou: 0 }],
		trackerProjects: null,
		projectSnapshots: {},
		work: { all: [], running: [], needsYou: [], pastDue: [], waiting: [], done: [] } as unknown as HomeView['work'],
		owner: false,
		needsMac: false,
		linkedComputers: 0,
		computers: null,
		trackerConnected: false,
		quotaConnected: false,
		now: Date.parse('2026-12-21T00:00:00Z')
	};

	const platforms: Platform[] = ['ios', 'web'].map((id) => ({
		id,
		name: id === 'ios' ? 'iPhone' : 'Web',
		status: 'Live',
		description: id === 'ios' ? 'iOS app' : 'Browser app',
		technology: id === 'ios' ? 'Swift / WebView' : 'SvelteKit',
		path: `packages/${id}`,
		version: '1.0.0',
		build: mainInfo.commit.sha,
		recordedAt: '2026-12-20T12:00:00Z',
		adapters: []
	}));
	const rows: Placement[] = sampleParts.map((part) => ({
		part,
		kind: part.category === 'Factories' ? 'App factories' : part.category,
		on: ['ios', 'web']
	}));
</script>

<main class="pcb-catalog oh-page" data-harness-component="app-shell">
	<section class="pcb-sec" id="sec-made">
		<PageHeader title="Projects" composition="projects" expanded={true} {commitBuild} />
	</section>

	<section class="pcb-sec" id="sec-projects">
		<ProjectsPage {view} {commitBuild} readExplorer={async () => sampleParts} />
	</section>

	<section class="pcb-sec" id="sec-part-card">
		<div class="pcb-cards">
			{#each sampleParts as part (part.id)}
				<PartCard {part} commit={commitBuild.parts?.[part.id]?.commit} build={commitBuild.parts?.[part.id]?.build} onOpen={noop} />
			{/each}
		</div>
	</section>

	<section class="pcb-sec" id="sec-part-detail">
		<PartDetailTabs
			partId="TaskCard"
			partLabel="Task card"
			commit={commitBuild.parts?.TaskCard?.commit}
			build={commitBuild.parts?.TaskCard?.build}
			history={commitBuild.parts?.TaskCard?.history}
			historyCount={catalogCommits.length}
			onOpenCompare={noop}
			onOpenPart={noop}
			onOpenPr={noop}
		>
			{#snippet overview()}<p class="pcb-muted">Overview contract details.</p>{/snippet}
		</PartDetailTabs>
	</section>

	<section class="pcb-sec" id="sec-history-view">
		<PartDetailTabs
			partId="TaskCard"
			partLabel="Task card"
			commit={commitBuild.parts?.TaskCard?.commit}
			history={commitBuild.parts?.TaskCard?.history}
			historyCount={catalogCommits.length}
			initialTab="history"
			loadPartDiff={commitBuild.loadPartDiff}
			onOpenPr={noop}
		>
			{#snippet overview()}{/snippet}
		</PartDetailTabs>
	</section>

	<section class="pcb-sec" id="sec-diff-view">
		<PartDetailTabs
			partId="TaskCard"
			partLabel="Task card"
			commit={commitBuild.parts?.TaskCard?.commit}
			initialTab="history"
			initialDiff={catalogDiffSingle}
			onOpenPr={noop}
		>
			{#snippet overview()}{/snippet}
		</PartDetailTabs>
	</section>

	<section class="pcb-sec" id="sec-platforms">
		<PlatformsPage {platforms} {rows} {commitBuild} onOpen={noop} />
	</section>
</main>

<style>
	.pcb-catalog {
		max-width: 1120px;
		margin: 0 auto;
		padding: var(--hx-space-16);
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--hx-space-24);
		background: var(--hx-color-surface);
		color: var(--hx-color-text);
		font-family: var(--hx-type-font-sans, system-ui, sans-serif);
		box-sizing: border-box;
	}
	.pcb-sec {
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		gap: var(--hx-space-12);
		min-width: 0;
	}
	.pcb-cards {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 280px), 1fr));
		gap: var(--hx-space-14);
	}
	.pcb-muted {
		color: var(--hx-color-text-muted);
		margin: 0;
	}
</style>
