// @harness-uid u_kw7hf3onif
import { dirname, join, relative, resolve, sep } from 'node:path';

export const PROJECT_OPERATIONS_CLIENT_PATH =
	'packages/hub/src/components/projects-sessions/projectOperationsClient.ts';
export const LIST_PROJECTS_DEF_REL_PATH = 'designs/factories/ListProjects/factory.json';
export const READ_PROJECT_DEF_REL_PATH = 'designs/factories/ReadProject/factory.json';
export const BROWSER_PROJECTS_REL_PATH = 'packages/hub/src/routes/browserProjects.ts';

function relativeImport(fromFile: string, target: string): string {
	const path = relative(dirname(fromFile), target).split(sep).join('/');
	return path.startsWith('.') ? path : `./${path}`;
}

function projectClientTypes(): string {
	return `export const LIST_PROJECTS_PATH = '/api/projects' as const;
export const READ_PROJECT_PATH_PREFIX = '/api/projects/' as const;

const CONTROL_CHARS = /[\\u0000-\\u001f\\u007f]/;

export type ProjectListResult = Awaited<ReturnType<ReturnType<typeof browserProjects>['list']>>;
export type ProjectSummaryResult = Awaited<ReturnType<ReturnType<typeof browserProjects>['get']>>;
export type CreateProjectInput = Parameters<ReturnType<typeof browserProjects>['create']>[0];`;
}

function projectClientValidators(): string {
	return `function fail(code: string, message: string): never {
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
}`;
}

function projectClientOperations(): string {
	return `export function listProjects(api: BrowserApi): Promise<ProjectListResult> {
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
}`;
}

/** Generate the thin typed browser transport derived from server-side ListProjects/ReadProject contracts. */
export function projectClientSource(root: string): string {
	const from = resolve(root, PROJECT_OPERATIONS_CLIENT_PATH);
	const browserApi = relativeImport(from, resolve(root, 'packages/hub/src/utils/browserApi'));
	const browserProjectsPath = relativeImport(from, join(root, BROWSER_PROJECTS_REL_PATH)).replace(
		/\.ts$/,
		''
	);
	return [
		`import type { BrowserApi } from '${browserApi}';`,
		`import { browserProjects } from '${browserProjectsPath}';`,
		projectClientTypes(),
		projectClientValidators(),
		projectClientOperations()
	].join('\n\n');
}
