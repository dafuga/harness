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

export interface TaskBuildStage {
	stage: TaskBuildStageName;
	actor: string;
	result: 'pass' | 'fail';
	detail: string;
	minutes: number;
	costUsd: number;
}

/** Progress of one page handed to the Harness task queue, kept in the live receipt. */
export interface TaskBuild {
	plan: string;
	target: string;
	test: string;
	codeModel: string;
	intelligence: 'low' | 'medium' | 'high' | 'xhigh' | 'max';
	feature: string;
	task: string;
	worker: string;
	module?: string;
	registered?: string;
	checkpoint?: string;
	stages: TaskBuildStage[];
}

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
	now(): number;
}
