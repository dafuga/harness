import type { Actor, ProjectSummary } from 'collaboration';
import type { HubApiRuntime } from '../../utils/networking-security/hubRuntime';

export type ProjectDetailSummary = ProjectSummary & { executionAvailable: boolean };

export interface CreateProjectInput {
	name: string;
	repositoryId: number;
}

export interface ProjectsDataModule {
	list(): Promise<ProjectSummary[]>;
	read(projectId: string): Promise<ProjectDetailSummary>;
	create(input: CreateProjectInput): Promise<ProjectSummary>;
}

export interface ProjectsDataDeps {
	runtime: HubApiRuntime;
	actor: Actor;
}
