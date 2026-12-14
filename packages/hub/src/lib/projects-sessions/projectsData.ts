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

const HUB_TO_CONTRACT_ERROR: Record<string, string> = {
	'collaboration-disabled': 'COLLABORATION_DISABLED',
	forbidden: 'UNAUTHORIZED',
	'not-found': 'NOT_FOUND',
	'invalid-input': 'MALFORMED_REQUEST'
};

function rethrowContractError(error: unknown): never {
	const code = error && typeof error === 'object' && 'code' in error ? String(error.code) : '';
	const mapped = Object.hasOwn(HUB_TO_CONTRACT_ERROR, code)
		? HUB_TO_CONTRACT_ERROR[code]
		: undefined;
	if (mapped) {
		const message = error instanceof Error ? error.message : mapped;
		throw Object.assign(new Error(message), { code: mapped });
	}
	throw error;
}

/** Factory deps.projects adapter bound to a verified runtime and actor. */
export function projectsActionAdapter(
	runtime: HubApiRuntime,
	actor: Actor
): (action: string, request: Record<string, unknown>) => Promise<Record<string, unknown>> {
	const data = projectsData(runtime, actor);
	return async (action, request) => {
		try {
			if (action === 'read' && request.operation === 'list')
				return { projects: await data.list() };
			if (action === 'read' && request.operation === 'read')
				return { project: await data.read(String(request.projectId ?? '')) };
			if (action === 'write' && request.operation === 'create') {
				return {
					project: await data.create({
						name: String(request.name ?? ''),
						repositoryId: Number(request.repositoryId)
					})
				};
			}
		} catch (error) {
			rethrowContractError(error);
		}
		throw Object.assign(new Error(`Unsupported projects action: ${action}`), {
			code: 'MALFORMED_REQUEST'
		});
	};
}

/** Binds reusable project data operations to a verified runtime and actor. */
export function projectsData(runtime: HubApiRuntime, actor: Actor): ProjectsDataModule {
	return {
		list: () => listProjectsData(runtime, actor),
		read: (projectId) => readProjectData(runtime, actor, projectId),
		create: (input) => createProjectData(runtime, actor, input)
	};
}
