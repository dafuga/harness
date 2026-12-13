// @harness-uid u_kw7hf3onif
import { dirname, join, relative, resolve, sep } from 'node:path';

export const PROJECT_OPERATIONS_CLIENT_PATH =
	'packages/hub/src/components/projects-sessions/projectOperationsClient.ts';
export const READ_PROJECT_STEP_REL_PATH =
	'output/built-factories/ReadProject/steps/read-project/read-project.ts';
export const LIST_PROJECTS_STEP_REL_PATH =
	'output/built-factories/ListProjects/steps/list-projects/list-projects.ts';
export const BROWSER_PROJECTS_REL_PATH = 'packages/hub/src/routes/browserProjects.ts';

function relativeImport(fromFile: string, target: string): string {
	const path = relative(dirname(fromFile), target).split(sep).join('/');
	return path.startsWith('.') ? path : `./${path}`;
}

function projectClientTypes(): string {
	return `export const LIST_PROJECTS_PATH = '/api/projects' as const;
export const READ_PROJECT_PATH_PREFIX = '/api/projects/' as const;

const CONTROL_CHARS = /[\\u0000-\\u001f\\u007f]/;

export interface ProjectRequestDescriptor {
	method: 'GET';
	path: string;
	body: null;
}

export type ProjectListResult = Awaited<ReturnType<ReturnType<typeof browserProjects>['list']>>;
export type ProjectSummaryResult = Awaited<ReturnType<ReturnType<typeof browserProjects>['get']>>;`;
}

function projectClientValidators(): string {
	return `function fail(code: string, message: string): never {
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
		fail('MALFORMED_REQUEST', \`\${factoryName} step did not return a request descriptor\`);
	}
	const req = raw.request;
	const extraKey = Object.keys(req).find(
		(key) => key !== 'method' && key !== 'path' && key !== 'body'
	);
	if (extraKey !== undefined) {
		fail(
			'MALFORMED_REQUEST',
			\`\${factoryName} request descriptor has unexpected key: \${extraKey}\`
		);
	}
	if (req.method !== 'GET' || req.path !== expectedPath || req.body !== null) {
		fail(
			'MALFORMED_REQUEST',
			\`\${factoryName} request descriptor drifted from GET \${expectedPath}\`
		);
	}
	return { method: 'GET', path: expectedPath, body: null };
}`;
}

function projectClientOperations(): string {
	return `export async function listProjects(api: BrowserApi): Promise<ProjectListResult> {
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
		\`\${READ_PROJECT_PATH_PREFIX}\${encodeURIComponent(validatedId)}\`,
		'ReadProject'
	);
	return browserProjects(api).get(validatedId);
}`;
}

/** Generate the typed project operations browser client backed by ListProjects and ReadProject. */
export function projectClientSource(root: string): string {
	const from = resolve(root, PROJECT_OPERATIONS_CLIENT_PATH);
	const browserApi = relativeImport(from, resolve(root, 'packages/hub/src/utils/browserApi'));
	const browserProjectsPath = relativeImport(from, join(root, BROWSER_PROJECTS_REL_PATH)).replace(
		/\.ts$/,
		''
	);
	const listStep = relativeImport(from, join(root, LIST_PROJECTS_STEP_REL_PATH)).replace(
		/\.ts$/,
		''
	);
	const readStep = relativeImport(from, join(root, READ_PROJECT_STEP_REL_PATH)).replace(
		/\.ts$/,
		''
	);
	return [
		`import type { BrowserApi } from '${browserApi}';`,
		`import { browserProjects } from '${browserProjectsPath}';`,
		`import { executeListProjects } from '${listStep}';`,
		`import { executeReadProject } from '${readStep}';`,
		projectClientTypes(),
		projectClientValidators(),
		projectClientOperations()
	].join('\n\n');
}
