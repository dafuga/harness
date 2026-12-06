// @harness-uid u_kw7hf3onif
import type {
	ChangeLookup,
	ChangeVerdict,
	PartChange,
	PlanChange,
	PlanChangeRow
} from './buildChange.types';
import type { PartScaffoldShape } from './buildPartScaffold.types';
import type { Dropped, LayoutPort, PartLayout, PlanLayout, PlanLayouts } from './buildLayout.types';
import type { JudgeNotes, JudgeScope } from './buildLookGate.types';
import type { EyeChoice } from './part-tester/partEyeReview.types';
import type { HandedPart, HandoffPort } from './buildFailureHandoff.types';
import type { BuildLadderStep, BuildWay } from './buildPartLadder.types';
import type { WorkerOutcome } from './buildRetry.types';
import type { BuildCause, BuildPartKind } from './buildPartKind.types';
import type { JudgedPartRows } from './buildPartUses.types';
import type { BuildReuse, ReuseCandidate } from './buildReuse.types';
import type { ListedPart, ListPort, MarkedPart } from './componentRegistry.types';
import type { SizeVariant, StyleVariant } from './settleSharedParts.types';
import type { SheetedBuild, SheetPort } from './buildSheet.types';
import type { PageJudgment } from './liveReceipt.types';
export type { BuildCause, BuildPartKind } from './buildPartKind.types';
export type { WorkerOutcome } from './buildRetry.types';
export interface PlanPart extends PlanChange, PlanLayout, MarkedPart {
	name: string;
	description: string;
	usedBy: string[];
	image?: string | null;
	decision?: string;
	status?: string;
	sizeVariants?: SizeVariant[];
	styleVariants?: StyleVariant[];
}

/** The newest published `harness plan` run for one approved design. */
export interface PublishedPlan extends PlanLayouts {
	name: string;
	folder: string;
	designRevision: string;
	approvalItem: string;
	artboards: string[];
	main: PlanPart[];
	shared: PlanPart[];
	data: PlanPart[];
	/** A change plan's decisions, one row a part, as the plan saves them. */
	change?: { rows: PlanChangeRow[] };
}

export type TaskBuildStageName = 'contracts' | 'code' | 'tester';

export interface TaskBuildStage {
	stage: TaskBuildStageName;
	actor: string;
	result: 'pass' | 'fail';
	detail: string;
	minutes: number;
	/** Time spent waiting for CPU/memory admission before work started, recorded separately. */
	queuedMinutes?: number;
	costUsd: number;
	/** Judged coder turns a code row spent: a part is given two. */
	turns?: number;
	/** Why a failed row failed: Haiku's code (retry it), the contract or test, the budget, auth, infra, a broken user of a shared unit, or an existing component that differs from the design. */
	cause?: BuildCause;
	way?: BuildWay;
	step?: BuildLadderStep;
	computer?: string;
}

/** Where the parts of one build go: beside the page target, in the tree the build started on. */
export interface BuildPlace {
	item: string;
	plan: PublishedPlan;
	target: string;
	exists: (path: string) => boolean;
}

/** One planned part, built as its own module task from its own contract. */
export interface BuildPart extends PartChange, PartLayout, HandedPart, ListedPart {
	name: string;
	kind: BuildPartKind;
	component: string;
	description: string;
	image?: string | null;
	decision?: string;
	target: string;
	test: string;
	task: string;
	/** Plan names of the already-built parts this one composes. */
	uses: string[];
	/** The file existed before the build, so no task writes it. */
	reused: boolean;
	module?: string;
	registered?: string;
	/** The scaffold the build wrote into the part's files before its task; absent for a file that existed. */
	scaffold?: PartScaffoldShape;
	checkpoint?: string;
	/** The build-branch commit that carries this part's passed code, so its parents compose it. */
	landed?: string;
	/** Phase 3 ladder provenance recorded on the part in build.json. */
	way?: BuildWay;
	step?: BuildLadderStep;
	computer?: string;
	stages: TaskBuildStage[];
}

/** The build-owned judge of every part, fixed before any worker starts. */
export interface BuildJudge extends JudgeNotes {
	/** The committed file of every part's contract rows, read from the plan's design tree. */
	rows: string;
	/** SHA-256 over the rows file and the shared tester's files. */
	hash: string;
	/** Folder outside every task folder where the tester keeps its reports and screenshots. */
	out: string;
	/** Library folder Chromium needs on a host without its system libraries. */
	libs?: string;
}

/** What a part's task is built from besides the plan and the part. */
export interface TaskInputOptions {
	module: string;
	/** The source of each composed part's file on the build branch, by path. */
	landed?: Record<string, string | undefined>;
	/** The part's fixed rows and the judge that holds them, when the plan has a design tree. */
	rows?: JudgedPartRows;
	judge?: BuildJudge;
}

/** Progress of one page built bottom-up through the Harness task queue, kept in the live receipt. */
export interface TaskBuild extends SheetedBuild, Dropped, EyeChoice {
	plan: string;
	target: string;
	codeModel: string;
	intelligence: 'low' | 'medium' | 'high' | 'xhigh' | 'max';
	feature: string;
	worker: string;
	featureAdded?: boolean;
	/** The commit the build started on: a change check compares existing tests and props with it. */
	base?: string;
	/** Folder outside every task folder where the change check leaves its reports. */
	changeOut?: string;
	/** Part tasks that may run at once inside one wave; 12 unless set. */
	concurrency?: number;
	/** Spend set aside for each code attempt before it is dispatched; USD 0.25 unless set. */
	reserveUsd?: number;
	/** Absent when the plan has no design tree: then a part's own test is its only check. */
	judge?: BuildJudge;
	/** The registered components a part may import, listed once before the first wave. */
	reuse?: BuildReuse;
	/** Plan names selected with `--parts`; absent when building every part of the plan. */
	selected?: string[];
	parts: BuildPart[];
}

/** The code model and limits for every part, and whether a component file already exists. */
export type BuildCoder = Pick<
	TaskBuild,
	'codeModel' | 'intelligence' | 'concurrency' | 'reserveUsd' | 'base' | 'changeOut' | 'eyeModel'
> &
	ChangeLookup & {
		/** Comma-separated plan names passed to `--parts`. */
		parts?: string;
	};

export interface BuildTargetInput {
	target: string;
	title: string;
	/** Given with the test path, a missing target is written from its kind's scaffold template. */
	kind?: BuildPartKind;
	test?: string;
}

/** A registered target: its unit, the commit, and the scaffold written when the file was new. */
export interface RegisteredTarget {
	module: string;
	commit: string;
	scaffold?: PartScaffoldShape;
}

/** A passed part's checkpoint and the only files it may bring onto the build branch. */
export interface BuiltPartInput {
	component: string;
	checkpoint: string;
	files: string[];
}

/** What the reuse list is made from: the plan's folder, the page target and the registry's components. */
export interface ReuseListInput {
	plan: PublishedPlan;
	target: string;
	components: ReuseCandidate[];
	/** The build's own part files: a part is told of those as the parts it composes. */
	skip: string[];
}

/** Effects of the task build; the live build uses Harness services and tests use fakes. */
export interface TaskBuildPorts extends SheetPort, LayoutPort, HandoffPort, ListPort {
	/** Register every target in one index pass and one commit, in the order given. */
	registerTargets(targets: BuildTargetInput[]): Promise<RegisteredTarget[]>;
	/** Ensure SvelteKit packages affected by `targets` have `.svelte-kit/tsconfig.json` generated. */
	prepareSvelteKit?(targets: string[]): Promise<void>;
	/** List and commit the registered components the page's package can import; undefined when none. */
	reuse?(input: ReuseListInput): Promise<BuildReuse | undefined>;
	feature(input: { id: string; goal: string; tldr: string }): Promise<void>;
	add(input: Record<string, unknown>): Promise<void>;
	/** The source of a part's file on the build branch, once its wave has landed. */
	source(path: string): Promise<string | undefined>;
	/** Run the part's task; `turns` caps its judged coder turns, repairs included. */
	work(worker: string, module: string, files: string[], turns?: number): Promise<WorkerOutcome>;
	retry(task: string): Promise<void>;
	/** Fix and commit every part's rows; undefined when the plan holds no design tree. */
	judge(plan: PublishedPlan, scope?: JudgeScope): Promise<BuildJudge | undefined>;
	/** Before a part's worker runs: drop the verdict an earlier build left where its own will lie. */
	forget(judge: BuildJudge, part: BuildPart): Promise<void>;
	/** The shared tester's latest verdict on a part, in one line; undefined when it left none. */
	verdict(judge: BuildJudge, part: BuildPart): Promise<string | undefined>;
	/** Whole-page viewport/theme judgment summary from the tester report; undefined when absent. */
	pageJudgment?(judge: BuildJudge, part: BuildPart): Promise<PageJudgment | undefined>;
	/** The change check's latest report on an edited part; undefined when it left none. */
	change?(build: TaskBuild, part: BuildPart): Promise<ChangeVerdict | undefined>;
	/** Commit the passed parts' files on the build branch; returns that commit. */
	land(parts: BuiltPartInput[]): Promise<string>;
	note(text: string): Promise<void>;
	now(): number;
}
