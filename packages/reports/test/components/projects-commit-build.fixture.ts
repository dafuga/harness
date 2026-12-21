import type {
	BuildBadgeData,
	CommitDiffData
} from '../../src/components/projects-sessions/hub-home/commitBuild.types';
import type {
	PartCommitInfo,
	ProjectCommitBuildContext
} from '../../src/components/projects-sessions/hub-home/partCommitBuild.types';
import type { ProjectPart } from '../../src/lib/projects-sessions/hub-home/ProjectsFactory';

export const mainCommit: PartCommitInfo = {
	commit: {
		sha: '507a93e1234567890abcdef1234567890abcdef1',
		message: 'Wire build status pills',
		why: 'Shows live commit and build state.',
		author: 'Test Author',
		time: 'today 08:40',
		branch: 'main',
		isCurrent: true
	},
	stateInfo: { state: 'main' }
};

export const branchCommit: PartCommitInfo = {
	commit: {
		sha: '23e1b991234567890abcdef1234567890abcdef2',
		message: 'Visible focus ring on buttons',
		author: 'Test Author',
		time: 'today 08:40',
		branch: 'hub/task-card-computer',
		prNumber: 1612,
		prUrl: 'https://github.com/dafuga/harness/pull/1612',
		isCurrent: true
	},
	stateInfo: {
		state: 'branch',
		branch: 'hub/task-card-computer',
		prNumber: 1612,
		prUrl: 'https://github.com/dafuga/harness/pull/1612'
	}
};

export const differsBuild: BuildBadgeData = {
	partId: 'TasksPage',
	partLabel: 'Tasks',
	status: 'built-differs',
	connected: true,
	visual: true,
	matchPercent: 65,
	comparedLabel: 'compared today 08:40',
	builtPercent: 61,
	builtCount: 17,
	totalCount: 28,
	canCompare: true,
	location: { kind: 'build', version: '4.32.0', sha: mainCommit.commit.sha, builtAt: 'today' },
	missingParts: [
		{ id: 'QuotaFactory', label: 'Quota', kindLabel: 'app factory', status: 'not-built' }
	]
};

export const diffData: CommitDiffData = {
	mode: 'single',
	partName: 'Tasks',
	commit: branchCommit.commit,
	files: [
		{
			path: 'packages/hub/src/TaskCard.svelte',
			added: 3,
			removed: 1,
			lines: [{ kind: 'add', text: '+focus' }]
		}
	],
	tests: [{ name: 'TaskCard renders', passed: true }],
	measures: [{ label: 'Page size', value: '42 KB', delta: -1, unit: 'KB' }],
	pictureStatus: 'non-visual'
};

export const basePart: ProjectPart = {
	id: 'TasksPage',
	title: 'Tasks',
	category: 'Pages',
	status: 'Built',
	summary: 'Task board page.'
};

export const commitBuild: ProjectCommitBuildContext = {
	projectProgress: {
		title: 'Harness Hub',
		percent: 48,
		builtCount: 58,
		totalCount: 122,
		matchPercent: 76
	},
	parts: {
		TasksPage: {
			commit: branchCommit,
			build: differsBuild,
			history: {
				commits: [branchCommit.commit, mainCommit.commit],
				currentSha: branchCommit.commit.sha
			},
			historyCount: 2
		},
		TaskCard: {
			commit: branchCommit,
			build: { ...differsBuild, partId: 'TaskCard', status: 'building' }
		},
		ProjectsPage: {
			commit: {
				commit: { ...mainCommit.commit, sha: 'fc80e1d1234567890abcdef1234567890abcdef3' },
				stateInfo: { state: 'behind', behindCount: 1 }
			},
			build: { ...differsBuild, partId: 'ProjectsPage', partLabel: 'Projects' }
		},
		PartCard: {
			commit: {
				commit: { ...mainCommit.commit, sha: 'fc80e1d1234567890abcdef1234567890abcdef3' },
				stateInfo: { state: 'behind', behindCount: 1 }
			},
			build: { partId: 'PartCard', status: 'built-match' }
		},
		HomePage: { build: { partId: 'HomePage', status: 'not-built' } },
		QuotaFactory: { build: { partId: 'QuotaFactory', status: 'not-built' } }
	},
	platforms: {
		ios: {
			commit: branchCommit,
			build: { ...differsBuild, partId: 'ios', status: 'built-differs', matchPercent: 82 }
		},
		web: {
			commit: mainCommit,
			build: { partId: 'web', status: 'built-match', matchPercent: 98 }
		}
	},
	onOpenCompare: () => {},
	onOpenPr: () => {}
};
