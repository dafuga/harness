import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';
import { expect, test } from 'vitest';
import {
	assembleProjectClient,
	isProjectClientFactory
} from '../src/commands/development-tooling/factory-command/projectClientAssembly';
import {
	BROWSER_PROJECTS_REL_PATH,
	LIST_PROJECTS_DEF_REL_PATH,
	PROJECT_OPERATIONS_CLIENT_PATH,
	READ_PROJECT_DEF_REL_PATH
} from '../src/commands/development-tooling/factory-command/projectClientSource';

const REAL_LIST_DEF = readFileSync(join(process.cwd(), LIST_PROJECTS_DEF_REL_PATH), 'utf8');
const REAL_READ_DEF = readFileSync(join(process.cwd(), READ_PROJECT_DEF_REL_PATH), 'utf8');
const REAL_BROWSER_PROJECTS = readFileSync(join(process.cwd(), BROWSER_PROJECTS_REL_PATH), 'utf8');

interface ProjectSummaryFixture {
	id: string;
	name: string;
	sourceRepository: {
		id: number;
		owner: string;
		name: string;
		private: boolean;
		installationId: number;
	};
	createdAt: string;
	ownerId: string;
	role: 'owner' | 'writer' | 'commenter' | 'viewer';
}

interface GeneratedProjectClient {
	listProjects: (api: unknown) => Promise<ProjectSummaryFixture[]>;
	readProject: (api: unknown, projectId: string) => Promise<ProjectSummaryFixture>;
	createProject: (
		api: unknown,
		input: { name: string; repositoryId: number }
	) => Promise<ProjectSummaryFixture>;
}

function writeFixtureFile(root: string, relPath: string, content: string): void {
	const target = join(root, relPath);
	mkdirSync(dirname(target), { recursive: true });
	writeFileSync(target, content);
}

function seedValidWorkspace(root: string): void {
	writeFixtureFile(root, LIST_PROJECTS_DEF_REL_PATH, REAL_LIST_DEF);
	writeFixtureFile(root, READ_PROJECT_DEF_REL_PATH, REAL_READ_DEF);
	writeFixtureFile(root, BROWSER_PROJECTS_REL_PATH, REAL_BROWSER_PROJECTS);
	writeFixtureFile(
		root,
		'packages/hub/src/utils/browserApi.ts',
		`export interface BrowserApi {
	get<T>(path: string, query?: Record<string, string | null | undefined>): Promise<T>;
	send<T>(method: 'POST' | 'DELETE', path: string, body?: unknown): Promise<T>;
}\n`
	);
}

async function withFixture(
	setup: (root: string) => void,
	run: (root: string) => void | Promise<void>
): Promise<void> {
	const root = mkdtempSync(join(tmpdir(), 'project-client-assembly-'));
	try {
		setup(root);
		await run(root);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
}

function createApiSpy(responses: {
	list: ProjectSummaryFixture[];
	byPath: Record<string, ProjectSummaryFixture>;
	created?: ProjectSummaryFixture;
}) {
	const calls: Array<{ method: string; path: string; query?: unknown; body?: unknown }> = [];
	const api = {
		get: async <T>(path: string, query?: Record<string, string | null | undefined>): Promise<T> => {
			calls.push({ method: 'GET', path, ...(query !== undefined ? { query } : {}) });
			if (path === '/api/projects') return responses.list as T;
			const match = responses.byPath[path];
			if (!match) throw new Error(`Unexpected GET path: ${path}`);
			return match as T;
		},
		send: async <T>(method: 'POST' | 'DELETE', path: string, body?: unknown): Promise<T> => {
			calls.push({ method, path, body });
			if (method === 'POST' && path === '/api/projects' && responses.created)
				return responses.created as T;
			throw new Error(`Unexpected ${method} ${path}`);
		}
	};
	return { api, calls };
}

test('identifies ListProjects, ReadProject, and CreateProject as project client factories', () => {
	expect(isProjectClientFactory('ListProjects')).toBe(true);
	expect(isProjectClientFactory('ReadProject')).toBe(true);
	expect(isProjectClientFactory('CreateProject')).toBe(true);
	expect(isProjectClientFactory('ReadTasks')).toBe(false);
});

test('blocks when server contracts or browserProjects are missing or client-placed', async () => {
	await withFixture(
		() => {},
		async (root) => {
			expect(await assembleProjectClient(root)).toMatchObject({
				status: 'blocked',
				files: [],
				reason: expect.stringContaining(LIST_PROJECTS_DEF_REL_PATH)
			});

			writeFixtureFile(root, LIST_PROJECTS_DEF_REL_PATH, REAL_LIST_DEF);
			expect(await assembleProjectClient(root)).toMatchObject({
				status: 'blocked',
				files: [],
				reason: expect.stringContaining(READ_PROJECT_DEF_REL_PATH)
			});

			writeFixtureFile(root, READ_PROJECT_DEF_REL_PATH, REAL_READ_DEF);
			expect(await assembleProjectClient(root)).toMatchObject({
				status: 'blocked',
				files: [],
				reason: expect.stringContaining(BROWSER_PROJECTS_REL_PATH)
			});

			writeFixtureFile(root, BROWSER_PROJECTS_REL_PATH, REAL_BROWSER_PROJECTS);
			writeFixtureFile(
				root,
				LIST_PROJECTS_DEF_REL_PATH,
				JSON.stringify({
					name: 'ListProjects',
					steps: [{ id: 'list-projects', placement: 'client', inputs: [], outputs: ['request'] }]
				})
			);
			expect(await assembleProjectClient(root)).toMatchObject({
				status: 'blocked',
				files: [],
				reason: expect.stringContaining('placement "server"')
			});
			expect(existsSync(join(root, PROJECT_OPERATIONS_CLIENT_PATH))).toBe(false);
		}
	);
});

test('refuses to replace ungenerated projectOperationsClient.ts', async () => {
	await withFixture(
		(root) => {
			seedValidWorkspace(root);
			writeFixtureFile(root, PROJECT_OPERATIONS_CLIENT_PATH, 'export const custom = true;\n');
		},
		async (root) => {
			await expect(assembleProjectClient(root)).rejects.toThrow(
				/Refusing to replace ungenerated Project client source/
			);
		}
	);
});

test('assembles pure browser transport without client-side factory steps', async () => {
	await withFixture(seedValidWorkspace, async (root) => {
		const result = await assembleProjectClient(root);
		expect(result).toEqual({ status: 'ready', files: [PROJECT_OPERATIONS_CLIENT_PATH] });

		const code = readFileSync(join(root, PROJECT_OPERATIONS_CLIENT_PATH), 'utf8');
		expect(code.startsWith('// @harness-generated project-client-v1')).toBe(true);
		expect(code).not.toContain('built-factories');
		expect(code).toContain('browserProjects(api).list()');
		expect(code).toContain('browserProjects(api).get(ensureProjectId(projectId))');
		expect(code).toContain('browserProjects(api).create(input)');

		const sf = ts.createSourceFile(
			PROJECT_OPERATIONS_CLIENT_PATH,
			code,
			ts.ScriptTarget.ES2022,
			true,
			ts.ScriptKind.TS
		);
		const diags = (sf as ts.SourceFile & { parseDiagnostics: readonly ts.Diagnostic[] })
			.parseDiagnostics;
		expect(diags).toHaveLength(0);

		const client = (await import(
			pathToFileURL(join(root, PROJECT_OPERATIONS_CLIENT_PATH)).href
		)) as GeneratedProjectClient;

		const alpha: ProjectSummaryFixture = {
			id: 'a6196e55-8746-4bc5-bfeb-5e2c8771e241',
			name: 'Harness Ember',
			sourceRepository: {
				id: 101,
				owner: 'acme-org',
				name: 'example-project',
				private: true,
				installationId: 7
			},
			createdAt: '2026-12-01T00:00:00.000Z',
			ownerId: 'actor-1',
			role: 'owner'
		};
		const { api, calls } = createApiSpy({
			list: [alpha],
			byPath: { [`/api/projects/${alpha.id}`]: alpha },
			created: alpha
		});

		expect(await client.listProjects(api)).toEqual([alpha]);
		expect(await client.readProject(api, alpha.id)).toEqual(alpha);
		expect(await client.createProject(api, { name: 'Harness Ember', repositoryId: 101 })).toEqual(
			alpha
		);
		expect(calls).toEqual([
			{ method: 'GET', path: '/api/projects' },
			{ method: 'GET', path: `/api/projects/${alpha.id}` },
			{ method: 'POST', path: '/api/projects', body: { name: 'Harness Ember', repositoryId: 101 } }
		]);

		for (const badId of ['', '   ', '.', '..', 'bad\nid', null as unknown as string]) {
			expect(() => client.readProject(api, badId)).toThrow(/projectId/);
		}
	});
});
