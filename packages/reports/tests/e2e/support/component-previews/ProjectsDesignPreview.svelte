<script lang="ts">
	import AppShell from '../../../../src/components/projects-sessions/hub-home/AppShell.svelte';
	import ProjectsPage from '../../../../src/components/projects-sessions/hub-home/ProjectsPage.svelte';
	import type { HomeView } from '../../../../src/components/projects-sessions/hub-home/hubHomeView.types';
	import type { ProjectCommitBuildContext } from '../../../../src/components/projects-sessions/hub-home/partCommitBuild.types';
	import type { ProjectPart } from '../../../../src/lib/projects-sessions/hub-home/ProjectsFactory';
	import {
		catalogBuildBadges,
		catalogCommitStates,
		catalogCommits
	} from './commitBuildFixtures';

	const params = new URLSearchParams(
		typeof window === 'undefined' ? '' : window.location.search
	);
	const mode = params.get('state') ?? 'default';
	const noop = () => {};
	const mainInfo = catalogCommitStates.find((s) => s.stateInfo.state === 'main')!;
	const branchInfo = catalogCommitStates.find((s) => s.stateInfo.state === 'branch')!;
	const behindInfo = catalogCommitStates.find((s) => s.stateInfo.state === 'behind')!;

	const thumb = (label: string) =>
		`data:image/svg+xml;charset=utf-8,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 200"><rect width="320" height="200" fill="#191919"/><rect width="58" height="200" fill="#1f1f1d"/><rect x="8" y="14" width="38" height="8" rx="4" fill="#f3c33b"/><rect x="8" y="34" width="42" height="6" rx="3" fill="#3a3a36"/><rect x="8" y="48" width="36" height="6" rx="3" fill="#3a3a36"/><rect x="70" y="14" width="90" height="10" rx="4" fill="#f5f4f1"/><rect x="70" y="30" width="140" height="6" rx="3" fill="#5c5b55"/><rect x="70" y="48" width="76" height="134" rx="8" fill="#212121" stroke="#31312e"/><rect x="154" y="48" width="76" height="134" rx="8" fill="#212121" stroke="#31312e"/><rect x="238" y="48" width="72" height="134" rx="8" fill="#212121" stroke="#31312e"/><text x="70" y="193" font-family="sans-serif" font-size="10" fill="#8d8b84">${label}</text></svg>`)}`;

	const sampleParts: ProjectPart[] = [
		{
			id: 'TasksPage',
			title: 'Tasks',
			category: 'Pages',
			status: 'Built',
			summary: 'Task board page.',
			image: thumb('Tasks'),
			work: { queued: 2, running: 1 }
		},
		{
			id: 'ProjectsPage',
			title: 'Projects',
			category: 'Pages',
			status: 'Built',
			summary: 'Projects overview.',
			image: thumb('Projects'),
			work: { queued: 1, running: 0 }
		},
		{
			id: 'SchedulesPage',
			title: 'Schedules',
			category: 'Pages',
			status: 'Built',
			summary: 'Reminders and repeating jobs.',
			image: thumb('Schedules'),
			work: { queued: 1, running: 0 }
		},
		{
			id: 'HomePage',
			title: 'Home',
			category: 'Pages',
			status: 'Built',
			summary: 'Workspace home.',
			work: { queued: 1, running: 0 }
		},
		{
			id: 'AgentsPage',
			title: 'Agents',
			category: 'Pages',
			status: 'Built',
			summary: 'Connected agents.',
			work: { queued: 1, running: 0 }
		},
		{
			id: 'PlansPage',
			title: 'Plans',
			category: 'Pages',
			status: 'Built',
			summary: 'Shared plans.',
			work: { queued: 1, running: 0 }
		}
	];

	const commitBuild: ProjectCommitBuildContext = {
		projectProgress: {
			title: 'Harness Hub',
			percent: 46,
			builtCount: 58,
			totalCount: 125,
			matchPercent: 76
		},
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
			SchedulesPage: {
				commit: { commit: branchInfo.commit, stateInfo: branchInfo.stateInfo },
				build: { ...catalogBuildBadges[1], partId: 'SchedulesPage' }
			}
		},
		branches: [
			{
				branch: 'hub/parts-history',
				partsChanged: 9,
				lastTestedSha: '6ed8e66',
				testingNow: true,
				notTested: 1
			},
			{
				branch: 'hub/prototype-page',
				partsChanged: 1,
				lastTestedSha: 'b4846b2',
				notTested: 1,
				commitsBehind: 1
			},
			{
				branch: 'hub/task-card-computer',
				partsChanged: 1,
				lastTestedSha: 'fcdcdbc',
				notTested: 1,
				commitsBehind: 2
			},
			{
				branch: 'hub/prototype-canvas',
				partsChanged: 1,
				lastTestedSha: '540c73c',
				notTested: 1,
				commitsBehind: 2
			}
		],
		onOpenCompare: noop,
		onOpenPr: noop
	};

	const projectNames = ['BuildFlexity', 'Harbor', 'Nudge', 'RNG', 'Boating', 'Email Router'];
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
		projectsFailed: mode === 'error',
		projectDirectory: projectNames.map((name) => ({ name, state: 'quiet', needsYou: 0 })),
		trackerProjects: null,
		projectSnapshots: {},
		work: {
			all: [],
			running: [],
			needsYou: [],
			pastDue: [],
			waiting: [],
			done: []
		} as unknown as HomeView['work'],
		owner: true,
		needsMac: false,
		linkedComputers: 1,
		computers: null,
		trackerConnected: true,
		quotaConnected: true,
		now: Date.parse('2026-12-21T08:30:00Z')
	};

	function readExplorer(): Promise<ProjectPart[]> {
		if (mode === 'loading') return new Promise(() => {});
		if (mode === 'error') return Promise.reject(new Error('Network unavailable'));
		if (mode === 'empty') return Promise.resolve([]);
		return Promise.resolve(sampleParts);
	}
</script>

<AppShell
	activePage="projects"
	scope="work"
	mockMode={true}
	alerts={{
		openTasks: 8,
		needsYou: 0,
		remindersDue: 2,
		plansWaiting: 0,
		vaultWaiting: 5,
		quotaPercent: 60
	}}
	onNavigate={noop}
	onScopeChange={noop}
>
	<ProjectsPage
		{view}
		commitBuild={mode === 'default' ? commitBuild : undefined}
		{readExplorer}
	/>
</AppShell>
