// @harness-uid u_kw7hf3onif
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { format, resolveConfig } from 'prettier';
import { ExpectedCliError } from '../../../core/errors';
import {
	BROWSER_PROJECTS_REL_PATH,
	LIST_PROJECTS_DEF_REL_PATH,
	PROJECT_OPERATIONS_CLIENT_PATH,
	READ_PROJECT_DEF_REL_PATH,
	projectClientSource
} from './projectClientSource';

export const PROJECT_CLIENT_FACTORIES = ['ListProjects', 'ReadProject', 'CreateProject'] as const;
export type ProjectClientFactory = (typeof PROJECT_CLIENT_FACTORIES)[number];

const tsMarker = '// @harness-generated project-client-v1';

export interface ProjectClientAssembly {
	status: 'ready' | 'blocked';
	files: string[];
	reason?: string;
}

export function isProjectClientFactory(name: string): name is ProjectClientFactory {
	return (PROJECT_CLIENT_FACTORIES as readonly string[]).includes(name);
}

interface ContractSpec {
	factory: 'ListProjects' | 'ReadProject';
	stepId: string;
	defRelPath: string;
	requiredInputs: readonly string[];
	requiredOutput: string;
}

const CONTRACT_SPECS: readonly ContractSpec[] = [
	{
		factory: 'ListProjects',
		stepId: 'list-projects',
		defRelPath: LIST_PROJECTS_DEF_REL_PATH,
		requiredInputs: [],
		requiredOutput: 'projects'
	},
	{
		factory: 'ReadProject',
		stepId: 'read-project',
		defRelPath: READ_PROJECT_DEF_REL_PATH,
		requiredInputs: ['projectId'],
		requiredOutput: 'project'
	}
];

function verifyServerContract(root: string, spec: ContractSpec): string | undefined {
	const defPath = resolve(root, spec.defRelPath);
	if (!existsSync(defPath)) return `Missing server factory contract: ${spec.defRelPath}`;
	try {
		const raw = JSON.parse(readFileSync(defPath, 'utf8')) as {
			name?: unknown;
			steps?: Array<{
				id?: unknown;
				placement?: unknown;
				inputs?: unknown;
				outputs?: unknown;
			}>;
		};
		if (raw.name !== spec.factory) return `Expected ${spec.factory} factory definition`;
		const step = raw.steps?.find((entry) => entry.id === spec.stepId);
		const inputs = Array.isArray(step?.inputs) ? step.inputs : [];
		const outputs = Array.isArray(step?.outputs) ? step.outputs : [];
		const exactInputs =
			inputs.length === spec.requiredInputs.length &&
			spec.requiredInputs.every((key) => inputs.includes(key));
		if (!step || step.placement !== 'server' || !exactInputs || !outputs.includes(spec.requiredOutput)) {
			return `${spec.factory}.${spec.stepId} contract must declare placement "server", inputs [${spec.requiredInputs.join(', ')}], and output "${spec.requiredOutput}"`;
		}
		return undefined;
	} catch {
		return `Invalid ${spec.defRelPath} JSON`;
	}
}

function verifyBrowserProjects(root: string): string | undefined {
	const target = resolve(root, BROWSER_PROJECTS_REL_PATH);
	if (!existsSync(target)) return `Missing browserProjects client: ${BROWSER_PROJECTS_REL_PATH}`;
	const source = readFileSync(target, 'utf8');
	if (!/\bexport\s+function\s+browserProjects\s*\(/.test(source))
		return `${BROWSER_PROJECTS_REL_PATH} must export browserProjects`;
	if (!/\blist\s*:/.test(source) || !/\bget\s*:/.test(source) || !/\bcreate\s*:/.test(source))
		return `${BROWSER_PROJECTS_REL_PATH} must expose list, get, and create methods`;
	return undefined;
}

function assertGeneratedOrMissing(root: string, relPath: string): void {
	const current = resolve(root, relPath);
	if (existsSync(current) && !readFileSync(current, 'utf8').startsWith(tsMarker))
		throw new ExpectedCliError(`Refusing to replace ungenerated Project client source: ${relPath}`);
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
 * Emit the thin typed project operations browser transport derived from the server-side
 * ListProjects and ReadProject contracts and backed by browserProjects(api).
 */
export async function assembleProjectClient(root: string): Promise<ProjectClientAssembly> {
	for (const spec of CONTRACT_SPECS) {
		const issue = verifyServerContract(root, spec);
		if (issue) return { status: 'blocked', files: [], reason: issue };
	}
	const transportIssue = verifyBrowserProjects(root);
	if (transportIssue) return { status: 'blocked', files: [], reason: transportIssue };
	assertGeneratedOrMissing(root, PROJECT_OPERATIONS_CLIENT_PATH);
	const file = await writeGenerated(root, PROJECT_OPERATIONS_CLIENT_PATH, projectClientSource(root));
	return { status: 'ready', files: [file] };
}
