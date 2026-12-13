// @harness-uid u_kw7hf3onif
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { format, resolveConfig } from 'prettier';
import { ExpectedCliError } from '../../../core/errors';
import {
	BROWSER_PROJECTS_REL_PATH,
	LIST_PROJECTS_STEP_REL_PATH,
	PROJECT_OPERATIONS_CLIENT_PATH,
	READ_PROJECT_STEP_REL_PATH,
	projectClientSource
} from './projectClientSource';

export const PROJECT_CLIENT_FACTORIES = ['ListProjects', 'ReadProject'] as const;
export type ProjectClientFactory = (typeof PROJECT_CLIENT_FACTORIES)[number];

const LIST_PROJECTS_DEF = 'designs/factories/ListProjects/factory.json';
const READ_PROJECT_DEF = 'designs/factories/ReadProject/factory.json';
const tsMarker = '// @harness-generated project-client-v1';

export interface ProjectClientAssembly {
	status: 'ready' | 'blocked';
	files: string[];
	reason?: string;
}

export function isProjectClientFactory(name: string): name is ProjectClientFactory {
	return (PROJECT_CLIENT_FACTORIES as readonly string[]).includes(name);
}

interface StepSpec {
	factory: ProjectClientFactory;
	stepId: string;
	defRelPath: string;
	stepRelPath: string;
	exportName: string;
	requiredInputs: readonly string[];
	sourcePatterns: readonly (readonly [RegExp, string])[];
}

const STEP_SPECS: readonly StepSpec[] = [
	{
		factory: 'ListProjects',
		stepId: 'list-projects',
		defRelPath: LIST_PROJECTS_DEF,
		stepRelPath: LIST_PROJECTS_STEP_REL_PATH,
		exportName: 'executeListProjects',
		requiredInputs: [],
		sourcePatterns: [
			[/\bGET\b/, 'ListProjects.list-projects must produce a GET request'],
			[/['"]\/api\/projects['"]/, 'ListProjects.list-projects must target /api/projects']
		]
	},
	{
		factory: 'ReadProject',
		stepId: 'read-project',
		defRelPath: READ_PROJECT_DEF,
		stepRelPath: READ_PROJECT_STEP_REL_PATH,
		exportName: 'executeReadProject',
		requiredInputs: ['projectId'],
		sourcePatterns: [
			[/\bGET\b/, 'ReadProject.read-project must produce a GET request'],
			[
				/['"]\/api\/projects\/['"]/,
				'ReadProject.read-project must target /api/projects/:projectId'
			],
			[
				/\bencodeURIComponent\b/,
				'ReadProject.read-project must encode projectId with encodeURIComponent'
			],
			[/\bprojectId\b/, 'ReadProject.read-project must handle projectId input']
		]
	}
];

function verifyFactoryDef(root: string, spec: StepSpec): string | undefined {
	const defPath = resolve(root, spec.defRelPath);
	if (!existsSync(defPath)) return undefined;
	try {
		const raw = JSON.parse(readFileSync(defPath, 'utf8')) as {
			name?: unknown;
			steps?: Array<{ id?: unknown; inputs?: unknown; outputs?: unknown }>;
		};
		if (raw.name !== spec.factory) return `Expected ${spec.factory} factory definition`;
		const step = raw.steps?.find((entry) => entry.id === spec.stepId);
		const inputs = Array.isArray(step?.inputs) ? step.inputs : [];
		const outputs = Array.isArray(step?.outputs) ? step.outputs : [];
		const exactInputs =
			inputs.length === spec.requiredInputs.length &&
			spec.requiredInputs.every((key) => inputs.includes(key));
		if (!step || !exactInputs || !outputs.includes('request')) {
			return `${spec.factory}.${spec.stepId} definition must declare expected inputs and request output`;
		}
		return undefined;
	} catch {
		return `Invalid ${spec.defRelPath} JSON`;
	}
}

function verifyProjectStep(root: string, spec: StepSpec): string | undefined {
	const modPath = join(root, spec.stepRelPath);
	if (!existsSync(modPath)) {
		return `Missing built project operation: ${spec.factory}.${spec.stepId}`;
	}
	const defIssue = verifyFactoryDef(root, spec);
	if (defIssue) return defIssue;
	const source = readFileSync(modPath, 'utf8');
	const exportPattern = new RegExp(`\\bexport\\s+async\\s+function\\s+${spec.exportName}\\s*\\(`);
	if (!exportPattern.test(source)) {
		return `${spec.factory}.${spec.stepId} has no expected ${spec.exportName} entrypoint`;
	}
	for (const [pattern, message] of spec.sourcePatterns) {
		if (!pattern.test(source)) return message;
	}
	return undefined;
}

function verifyBrowserProjects(root: string): string | undefined {
	const target = resolve(root, BROWSER_PROJECTS_REL_PATH);
	if (!existsSync(target)) {
		return `Missing browserProjects client: ${BROWSER_PROJECTS_REL_PATH}`;
	}
	const source = readFileSync(target, 'utf8');
	if (!/\bexport\s+function\s+browserProjects\s*\(/.test(source)) {
		return `${BROWSER_PROJECTS_REL_PATH} must export browserProjects`;
	}
	if (!/\blist\s*:/.test(source) || !/\bget\s*:/.test(source)) {
		return `${BROWSER_PROJECTS_REL_PATH} must expose list and get methods`;
	}
	return undefined;
}

function assertGeneratedOrMissing(root: string, relPath: string): void {
	const current = resolve(root, relPath);
	if (existsSync(current) && !readFileSync(current, 'utf8').startsWith(tsMarker)) {
		throw new ExpectedCliError(`Refusing to replace ungenerated Project client source: ${relPath}`);
	}
}

async function writeGenerated(root: string, relPath: string, content: string): Promise<string> {
	const current = resolve(root, relPath);
	const raw = `${tsMarker}\n${content.trim()}\n`;
	const source = await format(raw, {
		...((await resolveConfig(current)) ?? {}),
		filepath: current
	});
	mkdirSync(dirname(current), { recursive: true });
	writeFileSync(current, source);
	return relPath;
}

/**
 * Emit the typed project operations browser client backed by ListProjects and ReadProject
 * request descriptors and the real browserProjects(api) transport.
 */
export async function assembleProjectClient(root: string): Promise<ProjectClientAssembly> {
	for (const spec of STEP_SPECS) {
		const issue = verifyProjectStep(root, spec);
		if (issue) return { status: 'blocked', files: [], reason: issue };
	}
	const transportIssue = verifyBrowserProjects(root);
	if (transportIssue) return { status: 'blocked', files: [], reason: transportIssue };
	assertGeneratedOrMissing(root, PROJECT_OPERATIONS_CLIENT_PATH);
	const file = await writeGenerated(
		root,
		PROJECT_OPERATIONS_CLIENT_PATH,
		projectClientSource(root)
	);
	return { status: 'ready', files: [file] };
}
