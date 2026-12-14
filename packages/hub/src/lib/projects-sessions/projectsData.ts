import type { Actor, ProjectSummary } from 'collaboration';
import { hubFail } from '../../utils/development-tooling/hubJson';
import type { HubApiRuntime } from '../../utils/networking-security/hubRuntime';
import type {
	CreateProjectInput,
	ProjectDetailSummary,
	ProjectsDataModule
} from './projectsData.types';

const PROJECT_UUID = /^[a-f0-9-]{36}$/;

function isCollaborationDisabled(error: unknown): boolean {
	return Boolean(
		error &&
			typeof error === 'object' &&
			'code' in error &&
			error.code === 'collaboration-disabled'
	);
}

/**
 * Lists projects for the authenticated actor.
 * Note: for the configured owner, `collaboration-disabled` currently returns `[]` to preserve
 * existing behaviour (the page shows "no projects" even when collaboration is switched off;
 * a dedicated disabled state is tracked separately).
 */
export async function listProjectsData(
	runtime: HubApiRuntime,
	actor: Actor
): Promise<ProjectSummary[]> {
	try {
		return await runtime.connect().api.listProjects(actor);
	} catch (error) {
		if (actor.id === runtime.projectOwnerId && isCollaborationDisabled(error)) return [];
		throw error;
	}
}

/** Reads one project by UUID and computes whether hosted execution is available for the actor. */
export async function readProjectData(
	runtime: HubApiRuntime,
	actor: Actor,
	projectId: string
): Promise<ProjectDetailSummary> {
	if (!PROJECT_UUID.test(projectId)) return hubFail('invalid-input');
	const project = await runtime.connect().api.getProject(actor, projectId);
	const executionAvailable =
		['owner', 'writer'].includes(project.role) &&
		Boolean(await runtime.agent?.available(project));
	return { ...project, executionAvailable };
}

/** Creates a project for the authenticated actor in the configured collaboration repository. */
export async function createProjectData(
	runtime: HubApiRuntime,
	actor: Actor,
	input: CreateProjectInput
): Promise<ProjectSummary> {
	return runtime.connect().api.createProject(actor, {
		name: String(input.name ?? ''),
		repositoryId: Number(input.repositoryId)
	});
}

/** Binds reusable project data operations to a verified runtime and actor. */
export function projectsData(runtime: HubApiRuntime, actor: Actor): ProjectsDataModule {
	return {
		list: () => listProjectsData(runtime, actor),
		read: (projectId) => readProjectData(runtime, actor, projectId),
		create: (input) => createProjectData(runtime, actor, input)
	};
}
