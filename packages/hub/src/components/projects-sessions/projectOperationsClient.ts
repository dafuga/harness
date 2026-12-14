// @harness-generated project-client-v1
import type { BrowserApi } from '../../utils/browserApi';

import { browserProjects } from '../../routes/browserProjects';

export const LIST_PROJECTS_PATH = '/api/projects' as const;
export const READ_PROJECT_PATH_PREFIX = '/api/projects/' as const;

const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;

export type ProjectListResult = Awaited<ReturnType<ReturnType<typeof browserProjects>['list']>>;
export type ProjectSummaryResult = Awaited<ReturnType<ReturnType<typeof browserProjects>['get']>>;
export type CreateProjectInput = Parameters<ReturnType<typeof browserProjects>['create']>[0];

function fail(code: string, message: string): never {
	const error = new Error(message) as Error & { code: string };
	error.code = code;
	throw error;
}

function ensureProjectId(projectId: string): string {
	if (
		typeof projectId !== 'string' ||
		projectId.trim().length === 0 ||
		projectId === '.' ||
		projectId === '..' ||
		CONTROL_CHARS.test(projectId)
	) {
		fail('MALFORMED_REQUEST', 'projectId must be a nonempty safe slug');
	}
	return projectId;
}

export function listProjects(api: BrowserApi): Promise<ProjectListResult> {
	return browserProjects(api).list();
}

export function readProject(api: BrowserApi, projectId: string): Promise<ProjectSummaryResult> {
	return browserProjects(api).get(ensureProjectId(projectId));
}

export function createProject(
	api: BrowserApi,
	input: CreateProjectInput
): Promise<ProjectSummaryResult> {
	return browserProjects(api).create(input);
}
