// @harness-uid u_kw7hf3onif
import type {
	ChangeLookup,
	ChangeVerdict,
	PartChange,
	PlanChange,
	PlanChangeRow
} from './buildChange.types';
import type { JudgedPartRows } from './buildPartUses.types';
export interface PlanPart extends PlanChange {
	name: string;
	description: string;
	usedBy: string[];
	image?: string | null;
	decision?: string;
	status?: string;
}

/** The newest published `harness plan` run for one approved design. */
export interface PublishedPlan {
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

export type BuildCause = 'code' | 'contract' | 'budget' | 'spawn' | 'compat' | 'start';

export interface TaskBuildStage {
	stage: TaskBuildStageName;
	actor: string;
	result: 'pass' | 'fail';
	detail: string;
	minutes: number;
	costUsd: number;
	/** Why a failed row failed: Haiku's code (retry it), the contract or test, the budget, a broken user of a shared unit, or a worker that was never started. */
	cause?: BuildCause;
}

export type BuildPartKind = 'component' | 'section' | 'page';

/** Where the parts of one build go: beside the page target, in the tree the build started on. */
export interface BuildPlace {
	item: string;
	plan: PublishedPlan;
	target: string;
	exists: (path: string) => boolean;
}

/** One planned part, built as its own module task from its own contract. */
export interface BuildPart extends PartChange {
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
	checkpoint?: string;
	/** The build-branch commit that carries this part's passed code, so its parents compose it. */
	landed?: string;
	stages: TaskBuildStage[];
}

/** The build-owned judge of every part, fixed before any worker starts. */
export interface BuildJudge {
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
export interface TaskBuild {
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
	parts: BuildPart[];
}

/** The code model and limits for every part, and whether a component file already exists. */
export type BuildCoder = Pick<
	TaskBuild,
	'codeModel' | 'intelligence' | 'concurrency' | 'reserveUsd' | 'base' | 'changeOut'
> &
	ChangeLookup;

export interface WorkerOutcome {
	status: string;
	error?: string;
	checkpoint?: string;
	model?: string;
	costUsd: number;
	checkPassed: boolean;
	/** How long the turn's launches waited for CPU and memory admission. */
	startWaitMs?: number;
}

export interface BuildTargetInput {
	target: string;
	title: string;
}

/** A passed part's checkpoint and the only files it may bring onto the build branch. */
export interface BuiltPartInput {
	component: string;
	checkpoint: string;
	files: string[];
}

/** Effects of the task build; the live build uses Harness services and tests use fakes. */
export interface TaskBuildPorts {
	/** Register every target in one index pass and one commit, in the order given. */
	registerTargets(targets: BuildTargetInput[]): Promise<{ module: string; commit: string }[]>;
	feature(input: { id: string; goal: string; tldr: string }): Promise<void>;
	add(input: Record<string, unknown>): Promise<void>;
	/** The source of a part's file on the build branch, once its wave has landed. */
	source(path: string): Promise<string | undefined>;
	work(worker: string, module: string, files: string[]): Promise<WorkerOutcome>;
	retry(task: string): Promise<void>;
	/** Fix and commit every part's rows; undefined when the plan holds no design tree. */
	judge(plan: PublishedPlan): Promise<BuildJudge | undefined>;
	/** The shared tester's latest verdict on a part, in one line; undefined when it left none. */
	verdict(judge: BuildJudge, part: BuildPart): Promise<string | undefined>;
	/** The change check's latest report on an edited part; undefined when it left none. */
	change?(build: TaskBuild, part: BuildPart): Promise<ChangeVerdict | undefined>;
	/** Commit the passed parts' files on the build branch; returns that commit. */
	land(parts: BuiltPartInput[]): Promise<string>;
	note(text: string): Promise<void>;
	now(): number;
}
