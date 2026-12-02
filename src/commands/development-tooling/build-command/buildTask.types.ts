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
	/** The checkpoint is on the build branch, so parts that compose this one can import it. */
	landed?: boolean;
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
	parts: BuildPart[];
}

/** The code model for every part, and whether a component file already exists. */
export type BuildCoder = Pick<TaskBuild, 'codeModel' | 'intelligence'> & {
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

/** Effects of the task build; the live build uses Harness services and tests use fakes. */
export interface TaskBuildPorts {
	registerTarget(target: string, title: string): Promise<{ module: string; commit: string }>;
	feature(input: { id: string; goal: string; tldr: string }): Promise<void>;
	add(input: Record<string, unknown>): Promise<void>;
	work(worker: string, module: string, files: string[]): Promise<WorkerOutcome>;
	retry(task: string): Promise<void>;
	land(commit: string): Promise<void>;
	now(): number;
}
