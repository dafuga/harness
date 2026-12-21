import { vi } from 'vitest';
import type {
	LandDependencies,
	PullRequestInfo,
	UnitRunReceipt,
	UnitRunRequest
} from '../../../src/workflows/projects-sessions/land-pull-request/landPullRequest.types';

export const sha = (digit: string) => digit.repeat(40);
export const lastMain = sha('0');
export const base1 = sha('1');
export const base2 = sha('2');
export const head1 = sha('3');
export const head2 = sha('4');
export const tree1 = sha('5');
export const tree2 = sha('6');
export const mergeSha = sha('7');

function buildPullState(overrides?: Partial<PullRequestInfo>): PullRequestInfo {
	return {
		number: 42,
		title: 'feat: small change',
		state: 'OPEN',
		isDraft: false,
		baseRefName: 'main',
		headRefName: 'feat/small',
		headRefOid: head1,
		isCrossRepository: false,
		mergeCommit: null,
		...overrides
	};
}

export function createMockLandDeps(overrides?: {
	pull?: Partial<PullRequestInfo>;
	receipt?: Partial<UnitRunReceipt>;
	lastTested?: string;
}) {
	let merged = false;
	let currentBase = base1;
	const pullState = buildPullState(overrides?.pull);
	const notes: Array<{ item: string; text: string }> = [];
	const recorded: Array<{ branch: string; head: string }> = [];
	const git = mockGit(
		pullState,
		() => merged,
		() => {
			merged = true;
		},
		() => currentBase
	);
	const units = mockUnits(overrides, recorded);
	const tracker = {
		postNote: vi.fn(async (item: string, text: string) => {
			notes.push({ item, text });
			return true;
		})
	};
	let clock = 1000;
	const deps: LandDependencies = { git, units, tracker, now: () => (clock += 250) };
	return {
		deps,
		git,
		units,
		tracker,
		notes,
		recorded,
		setBase: (next: string) => {
			currentBase = next;
		}
	};
}

function mockGit(
	pullState: PullRequestInfo,
	isMerged: () => boolean,
	markMerged: () => void,
	getBase: () => string
) {
	return {
		resolveRepo: vi.fn(async () => 'dafuga/harness'),
		readPull: vi.fn(async () =>
			isMerged()
				? { ...pullState, state: 'MERGED' as const, mergeCommit: { oid: mergeSha } }
				: pullState
		),
		fetchRefs: vi.fn(async () => {}),
		remoteBranchSha: vi.fn(async () => getBase()),
		createWorktree: vi.fn(async () => '/tmp/wt-mock'),
		removeWorktree: vi.fn(async () => {}),
		isAncestor: vi.fn(async () => true),
		rebase: vi.fn(async () => ({ head: head1, rebased: false })),
		treeSha: vi.fn(async (_worktree: string, _commit: string) => tree1),
		pushBranch: vi.fn(async () => {}),
		mergePull: vi.fn(async () => {
			markMerged();
		}),
		diffSummary: vi.fn(async () => ' src/a.ts | 2 +-\n@@ -1 +1 @@\n-old\n+new'),
		gitCommonDir: vi.fn(async () => '/tmp/common-git'),
		defaultActor: vi.fn(async () => 'Daniel@mbp')
	};
}

function mockUnits(
	overrides: { receipt?: Partial<UnitRunReceipt>; lastTested?: string } | undefined,
	recorded: Array<{ branch: string; head: string }>
) {
	return {
		readBranchLastTested: vi.fn(() => overrides?.lastTested),
		recordBranchLastTested: vi.fn((_dir: string, branch: string, head: string) => {
			recorded.push({ branch, head });
		}),
		runUnits: vi.fn(
			async (_request: UnitRunRequest): Promise<UnitRunReceipt> => ({
				head: head1,
				tree: tree1,
				base: overrides?.lastTested ?? base1,
				passed: true,
				total: 3,
				cached: 1,
				elapsedMs: 1200,
				rows: [
					{ id: 'unit.a', elapsedMs: 500 },
					{ id: 'unit.b', elapsedMs: 600 }
				],
				...overrides?.receipt
			})
		)
	};
}
