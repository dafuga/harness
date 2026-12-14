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
	LIST_PROJECTS_STEP_REL_PATH,
	PROJECT_OPERATIONS_CLIENT_PATH,
	READ_PROJECT_STEP_REL_PATH
} from '../src/commands/development-tooling/factory-command/projectClientSource';

const REAL_LIST_STEP = readFileSync(join(process.cwd(), LIST_PROJECTS_STEP_REL_PATH), 'utf8');
const REAL_READ_STEP = readFileSync(join(process.cwd(), READ_PROJECT_STEP_REL_PATH), 'utf8');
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
}

function writeFixtureFile(root: string, relPath: string, content: string): void {
	const target = join(root, relPath);
	mkdirSync(dirname(target), { recursive: true });
	writeFileSync(target, content);
}

function seedBrowserApiTypes(root: string): void {
	writeFixtureFile(
		root,
		'packages/hub/src/utils/browserApi.ts',
		`export interface BrowserApi {
	get<T>(path: string, query?: Record<string, string | null | undefined>): Promise<T>;
	send<T>(method: 'POST' | 'DELETE', path: string, body?: unknown): Promise<T>;
}\n`
	);
}

function seedValidWorkspace(root: string): void {
	writeFixtureFile(root, LIST_PROJECTS_STEP_REL_PATH, REAL_LIST_STEP);
	writeFixtureFile(root, READ_PROJECT_STEP_REL_PATH, REAL_READ_STEP);
	writeFixtureFile(root, BROWSER_PROJECTS_REL_PATH, REAL_BROWSER_PROJECTS);
	seedBrowserApiTypes(root);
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
			throw new Error(`Unexpected ${method} ${path}`);
		}
	};
	return { api, calls };
}

test('identifies ListProjects and ReadProject as project client factories', () => {
	expect(isProjectClientFactory('ListProjects')).toBe(true);
	expect(isProjectClientFactory('ReadProject')).toBe(true);
	expect(isProjectClientFactory('ReadTasks')).toBe(false);
	expect(isProjectClientFactory('SubmitFeedback')).toBe(false);
});

test('blocks when ListProjects, ReadProject, or browserProjects is missing or non-compliant', async () => {
	await withFixture(
		() => {},
		async (root) => {
			expect(await assembleProjectClient(root)).toMatchObject({
				status: 'blocked',
				files: [],
				reason: expect.stringContaining('ListProjects.list-projects')
			});
			expect(existsSync(join(root, PROJECT_OPERATIONS_CLIENT_PATH))).toBe(false);

			writeFixtureFile(root, LIST_PROJECTS_STEP_REL_PATH, REAL_LIST_STEP);
			expect(await assembleProjectClient(root)).toMatchObject({
				status: 'blocked',
				files: [],
				reason: expect.stringContaining('ReadProject.read-project')
			});

			writeFixtureFile(root, READ_PROJECT_STEP_REL_PATH, REAL_READ_STEP);
			expect(await assembleProjectClient(root)).toMatchObject({
				status: 'blocked',
				files: [],
				reason: expect.stringContaining(BROWSER_PROJECTS_REL_PATH)
			});

			writeFixtureFile(root, BROWSER_PROJECTS_REL_PATH, REAL_BROWSER_PROJECTS);
			writeFixtureFile(
				root,
				READ_PROJECT_STEP_REL_PATH,
				'export async function wrongName() { return {}; }'
			);
			expect(await assembleProjectClient(root)).toMatchObject({
				status: 'blocked',
				files: [],
				reason: expect.stringContaining('executeReadProject')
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
			expect(readFileSync(join(root, PROJECT_OPERATIONS_CLIENT_PATH), 'utf8')).toContain(
				'custom = true'
			);
		}
	);
});

test('assembles syntax-valid projectOperationsClient.ts idempotently without fabricated data', async () => {
	await withFixture(seedValidWorkspace, async (root) => {
		const result = await assembleProjectClient(root);
		expect(result).toEqual({
			status: 'ready',
			files: [PROJECT_OPERATIONS_CLIENT_PATH]
		});

		const code = readFileSync(join(root, PROJECT_OPERATIONS_CLIENT_PATH), 'utf8');
		expect(code.startsWith('// @harness-generated project-client-v1')).toBe(true);
		expect(code).toContain('browserProjects(api).list()');
		expect(code).toContain('browserProjects(api).get(validatedId)');
		expect(code).not.toMatch(/personalMockFixtures|mockData|HARNESS_SPEECH_MOCK/);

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

		expect(await assembleProjectClient(root)).toEqual({
			status: 'ready',
			files: [PROJECT_OPERATIONS_CLIENT_PATH]
		});
	});
});

test('generated client calls real browserProjects(api) with canonical GET paths and returns actual projects including name', async () => {
	await withFixture(seedValidWorkspace, async (root) => {
		expect((await assembleProjectClient(root)).status).toBe('ready');
		const client = (await import(
			pathToFileURL(join(root, PROJECT_OPERATIONS_CLIENT_PATH)).href
		)) as GeneratedProjectClient;

		const alpha: ProjectSummaryFixture = {
			id: 'proj-alpha',
			name: 'Harness Ember',
			sourceRepository: {
				id: 101,
				owner: 'acme-org',
				name: 'harness-hub-ember',
				private: true,
				installationId: 7
			},
			createdAt: '2026-12-01T00:00:00.000Z',
			ownerId: 'actor-1',
			role: 'owner'
		};
		const encoded: ProjectSummaryFixture = {
			id: 'team/project alpha',
			name: 'Team Alpha Hub',
			sourceRepository: {
				id: 202,
				owner: 'acme-org',
				name: 'team-alpha',
				private: false,
				installationId: 9
			},
			createdAt: '2026-12-02T00:00:00.000Z',
			ownerId: 'actor-1',
			role: 'writer'
		};

		const { api, calls } = createApiSpy({
			list: [alpha, encoded],
			byPath: {
				'/api/projects/proj-alpha': alpha,
				'/api/projects/team%2Fproject%20alpha': encoded
			}
		});

		const listed = await client.listProjects(api);
		expect(listed).toEqual([alpha, encoded]);
		expect(listed.map((project) => project.name)).toEqual(['Harness Ember', 'Team Alpha Hub']);

		const single = await client.readProject(api, 'proj-alpha');
		expect(single).toEqual(alpha);
		expect(single.name).toBe('Harness Ember');

		const singleEncoded = await client.readProject(api, 'team/project alpha');
		expect(singleEncoded).toEqual(encoded);
		expect(singleEncoded.name).toBe('Team Alpha Hub');

		expect(calls).toEqual([
			{ method: 'GET', path: '/api/projects' },
			{ method: 'GET', path: '/api/projects/proj-alpha' },
			{ method: 'GET', path: '/api/projects/team%2Fproject%20alpha' }
		]);

		for (const badId of [
			'',
			'   ',
			'.',
			'..',
			'bad\nid',
			'unauthorized-proj',
			'forbidden',
			null as unknown as string,
			123 as unknown as string
		]) {
			await expect(client.readProject(api, badId)).rejects.toThrow();
		}
		expect(calls).toHaveLength(3);
	});
});

test('generated client rejects drifted or malformed request descriptors without calling BrowserApi', async () => {
	const driftedListCases = [
		`export async function executeListProjects() { return { request: { method: 'GET', path: '/api/projects/v2', body: null } }; }`,
		`export async function executeListProjects() { return { request: { method: 'POST', path: '/api/projects', body: null } }; }`,
		`export async function executeListProjects() { return { request: { method: 'GET', path: '/api/projects', body: {} } }; }`,
		`export async function executeListProjects() { return { request: { method: 'GET', path: '/api/projects', body: null, extra: true } }; }`,
		`export async function executeListProjects() { return { notRequest: true }; }`
	];

	for (const driftedList of driftedListCases) {
		await withFixture(seedValidWorkspace, async (root) => {
			expect((await assembleProjectClient(root)).status).toBe('ready');
			writeFixtureFile(root, LIST_PROJECTS_STEP_REL_PATH, driftedList);
			const client = (await import(
				pathToFileURL(join(root, PROJECT_OPERATIONS_CLIENT_PATH)).href
			)) as GeneratedProjectClient;
			const { api, calls } = createApiSpy({ list: [], byPath: {} });

			await expect(client.listProjects(api)).rejects.toThrow(/ListProjects/);
			expect(calls).toHaveLength(0);
		});
	}

	const driftedReadCases = [
		`export async function executeReadProject() { return { request: { method: 'GET', path: '/api/projects/other-id', body: null } }; }`,
		`export async function executeReadProject(i: { projectId: string }) { return { request: { method: 'POST', path: '/api/projects/' + encodeURIComponent(i.projectId), body: null } }; }`,
		`export async function executeReadProject(i: { projectId: string }) { return { request: { method: 'GET', path: '/api/projects/' + encodeURIComponent(i.projectId), body: { id: i.projectId } } }; }`,
		`export async function executeReadProject(i: { projectId: string }) { return { request: { method: 'GET', path: '/api/projects/' + encodeURIComponent(i.projectId), body: null, extra: 1 } }; }`,
		`export async function executeReadProject() { return null; }`
	];

	for (const driftedRead of driftedReadCases) {
		await withFixture(seedValidWorkspace, async (root) => {
			expect((await assembleProjectClient(root)).status).toBe('ready');
			writeFixtureFile(root, READ_PROJECT_STEP_REL_PATH, driftedRead);
			const client = (await import(
				pathToFileURL(join(root, PROJECT_OPERATIONS_CLIENT_PATH)).href
			)) as GeneratedProjectClient;
			const { api, calls } = createApiSpy({ list: [], byPath: {} });

			await expect(client.readProject(api, 'proj-alpha')).rejects.toThrow(/ReadProject/);
			expect(calls).toHaveLength(0);
		});
	}
});
