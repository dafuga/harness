// @harness-generated project-client-v1
import type { BrowserApi } from '../../utils/browserApi';

import { browserProjects } from '../../routes/browserProjects';

import { executeListProjects } from '../../../../../output/built-factories/ListProjects/steps/list-projects/list-projects';

import { executeReadProject } from '../../../../../output/built-factories/ReadProject/steps/read-project/read-project';

export const LIST_PROJECTS_PATH = '/api/projects' as const;
export const READ_PROJECT_PATH_PREFIX = '/api/projects/' as const;

const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;

export interface ProjectRequestDescriptor {
	method: 'GET';
	path: string;
	body: null;
}

export type ProjectListResult = Awaited<ReturnType<ReturnType<typeof browserProjects>['list']>>;
export type ProjectSummaryResult = Awaited<ReturnType<ReturnType<typeof browserProjects>['get']>>;

function fail(code: string, message: string): never {
	const error = new Error(message) as Error & { code: string };
	error.code = code;
	throw error;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
	return value !== null && typeof value === 'object' && !Array.isArray(value);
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

function verifyGetDescriptor(
	raw: unknown,
	expectedPath: string,
	factoryName: string
): ProjectRequestDescriptor {
	if (!isPlainObject(raw) || !isPlainObject(raw.request)) {
		fail('MALFORMED_REQUEST', `${factoryName} step did not return a request descriptor`);
	}
	const req = raw.request;
	const extraKey = Object.keys(req).find(
		(key) => key !== 'method' && key !== 'path' && key !== 'body'
	);
	if (extraKey !== undefined) {
		fail('MALFORMED_REQUEST', `${factoryName} request descriptor has unexpected key: ${extraKey}`);
	}
	if (req.method !== 'GET' || req.path !== expectedPath || req.body !== null) {
		fail('MALFORMED_REQUEST', `${factoryName} request descriptor drifted from GET ${expectedPath}`);
	}
	return { method: 'GET', path: expectedPath, body: null };
}

export async function listProjects(api: BrowserApi): Promise<ProjectListResult> {
	const stepResult = await executeListProjects({});
	verifyGetDescriptor(stepResult, LIST_PROJECTS_PATH, 'ListProjects');
	return browserProjects(api).list();
}

export async function readProject(
	api: BrowserApi,
	projectId: string
): Promise<ProjectSummaryResult> {
	const stepResult = await executeReadProject({ projectId });
	const validatedId = ensureProjectId(projectId);
	verifyGetDescriptor(
		stepResult,
		`${READ_PROJECT_PATH_PREFIX}${encodeURIComponent(validatedId)}`,
		'ReadProject'
	);
	return browserProjects(api).get(validatedId);
}
