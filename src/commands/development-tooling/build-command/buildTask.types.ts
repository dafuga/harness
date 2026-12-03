// @harness-uid u_kw7hf3onif
export interface PlanPart {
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
}

export type TaskBuildStageName = 'contracts' | 'code' | 'tester';

export type BuildCause = 'code' | 'contract' | 'budget';

export interface TaskBuildStage {
	stage: TaskBuildStageName;
	actor: string;
	result: 'pass' | 'fail';
	detail: string;
	minutes: number;
	costUsd: number;
	/** Why a failed row failed: Haiku's code (retry it), the contract or test, or the budget. */
	cause?: BuildCause;
}

export type BuildPartKind = 'component' | 'section' | 'page';

/** One planned part, built as its own module task from its own contract. */
export interface BuildPart {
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

/** Progress of one page built bottom-up through the Harness task queue, kept in the live receipt. */
export interface TaskBuild {
	plan: string;
	target: string;
	codeModel: string;
	intelligence: 'low' | 'medium' | 'high' | 'xhigh' | 'max';
	feature: string;
	worker: string;
	featureAdded?: boolean;
	/** Part tasks that may run at once inside one wave; 12 unless set. */
	concurrency?: number;
	/** Spend set aside for each code attempt before it is dispatched; USD 0.25 unless set. */
	reserveUsd?: number;
	parts: BuildPart[];
}

/** The code model and limits for every part, and whether a component file already exists. */
export type BuildCoder = Pick<
	TaskBuild,
	'codeModel' | 'intelligence' | 'concurrency' | 'reserveUsd'
> & {
	exists: (path: string) => boolean;
};

export interface WorkerOutcome {
	status: string;
	error?: string;
	checkpoint?: string;
	model?: string;
	costUsd: number;
	checkPassed: boolean;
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
	/** Commit the passed parts' files on the build branch; returns that commit. */
	land(parts: BuiltPartInput[]): Promise<string>;
	note(text: string): Promise<void>;
	now(): number;
}
