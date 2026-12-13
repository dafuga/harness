import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Command } from 'commander';
import ts from 'typescript';
import { expect, test } from 'vitest';
import { resolveRouteDestination, resolveStepApiRequest } from '../src/commands/development-tooling/factory-command/uiWiringApi';
import {
	assembleOperationApi,
	isOperationApiFactory
} from '../src/commands/development-tooling/factory-command/operationApiAssembly';
import {
	OPERATION_MIGRATION_PATH,
	OPERATION_SPECS,
	type OperationSpec
} from '../src/commands/development-tooling/factory-command/operationDataSource';
import {
	operationHandlerPath,
	operationModulePath,
	operationRoutePath
} from '../src/commands/development-tooling/factory-command/operationRouteSource';
import { registerFactoryBuild } from '../src/commands/development-tooling/factory-command/registerFactoryBuild';

function writeStepFixture(root: string, spec: OperationSpec, body?: string): void {
	const file = operationModulePath(root, spec);
	mkdirSync(join(file, '..'), { recursive: true });
	const code =
		body ??
		`export async function execute${spec.factory}(input: Record<string, unknown>, deps: { d1: (a: string, r: Record<string, unknown>) => Promise<Record<string, unknown>> }) {
	const reply = await deps.d1('read', { operation: '${spec.factory}', ...input });
	return { ${spec.outputKey}: reply.${spec.outputKey} ?? [], nextCursor: reply.nextCursor ?? null };
}`;
	writeFileSync(file, code);
}

async function withTempRoot(run: (root: string) => void | Promise<void>) {
	const root = mkdtempSync(join(tmpdir(), 'operation-api-assembly-'));
	try {
		await run(root);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
}

test('recognizes only the six supported read operation factories and registers CLI option', () => {
	for (const spec of OPERATION_SPECS) expect(isOperationApiFactory(spec.factory)).toBe(true);
	expect(isOperationApiFactory('ReadTasks')).toBe(false);
	expect(isOperationApiFactory('UnknownFactory')).toBe(false);

	const build = new Command('build');
	registerFactoryBuild(build);
	const factoryCmd = build.commands.find((c) => c.name() === 'factory');
	expect(factoryCmd?.options.some((o) => o.long === '--assemble-operation-api')).toBe(true);
});

test('blocks missing or non-compliant built steps (including snapshot references)', async () => {
	await withTempRoot(async (root) => {
		const plans = OPERATION_SPECS[0];
		expect(await assembleOperationApi(root, 'UnknownOp')).toMatchObject({
			status: 'blocked',
			reason: expect.stringContaining('Unsupported operation API factory')
		});
		expect(await assembleOperationApi(root, plans.factory)).toMatchObject({
			status: 'blocked',
			reason: expect.stringContaining('ReadPlans.read-plans')
		});

		writeStepFixture(
			root,
			plans,
			`export async function executeReadPlans(input: Record<string, unknown>) { return { plans: [input.snapshot], nextCursor: null }; }`
		);
		expect(await assembleOperationApi(root, plans.factory)).toMatchObject({
			status: 'blocked',
			reason: expect.stringContaining('snapshot')
		});

		writeStepFixture(
			root,
			plans,
			`export async function executeReadPlans() { return { plans: [], nextCursor: null }; }`
		);
		expect(await assembleOperationApi(root, plans.factory)).toMatchObject({
			status: 'blocked',
			reason: expect.stringContaining('d1 read')
		});
	});
});

test('generates shared 6-table migration, D1 modules, owner-only GET routes, and BrowserApi clients', async () => {
	await withTempRoot(async (root) => {
		for (const spec of OPERATION_SPECS) {
			const realStep = operationModulePath(process.cwd(), spec);
			writeStepFixture(root, spec, readFileSync(realStep, 'utf8'));
			const result = await assembleOperationApi(root, spec.factory);
			expect(result.status, spec.factory).toBe('ready');
			expect(result.files).toEqual([
				OPERATION_MIGRATION_PATH,
				spec.dataPath,
				operationHandlerPath(spec),
				operationRoutePath(spec),
				spec.clientPath
			]);

			const handler = readFileSync(join(root, operationHandlerPath(spec)), 'utf8');
			expect(handler).toMatch(/PlatformEnv = App[.]Platform\[['"]env['"]\]/);
			expect(handler).toContain('hubEnvConfig(');
			expect(handler).toContain('overviewSessions(config)');
			expect(handler).toContain(
				'session.actor.id !== config.HARNESS_TRACKER_OVERVIEW_OWNER_ACTOR_ID'
			);
			expect(handler).toContain(`execute${spec.factory}`);
			expect(handler).toContain(`Data.${spec.dataExport}(db, ownerId`);
			expect(handler).not.toMatch(/ownerId\s*[:,)]\s*(?:input|req)\./);
			expect(handler).not.toContain('snapshot');

			const route = readFileSync(join(root, operationRoutePath(spec)), 'utf8');
			expect(route).toContain('export const GET: RequestHandler');
			expect(route).toContain(`handle${spec.factory}(request, platform?.env)`);

			const client = readFileSync(join(root, spec.clientPath), 'utf8');
			expect(client).toContain(`/api/${spec.apiPath}`);
			expect(client).toContain(`export const ${spec.clientExport}`);
			expect(client).toContain(`typeof ${spec.domain}Data.${spec.dataExport}`);

			for (const rel of result.files.filter((f) => f.endsWith('.ts'))) {
				const code = readFileSync(join(root, rel), 'utf8');
				const sf = ts.createSourceFile(rel, code, ts.ScriptTarget.ES2022, true, ts.ScriptKind.TS);
				const diags = (sf as ts.SourceFile & { parseDiagnostics: readonly ts.Diagnostic[] })
					.parseDiagnostics;
				expect(diags, `Syntax error in ${rel}`).toHaveLength(0);
				expect(code).not.toMatch(/personalMockFixtures|mockData|HARNESS_SPEECH_MOCK/);
			}
		}

		const migration = readFileSync(join(root, OPERATION_MIGRATION_PATH), 'utf8');
		for (const spec of OPERATION_SPECS) {
			expect(migration).toContain(`CREATE TABLE IF NOT EXISTS ${spec.table}`);
		}
		expect(migration).not.toMatch(/\b(?:secret|password|token|credential|cookie|raw_body)\b/i);

		// Idempotent re-generation succeeds for already-generated files.
		expect((await assembleOperationApi(root, 'ReadPlans')).status).toBe('ready');
	});
});

test('refuses to replace ungenerated Operation API routes, data modules, or migration SQL', async () => {
	await withTempRoot(async (root) => {
		const spec = OPERATION_SPECS[1]; // ReadRequests (/api/vault/requests)
		writeStepFixture(root, spec);
		const route = join(root, operationRoutePath(spec));
		mkdirSync(join(route, '..'), { recursive: true });
		writeFileSync(route, 'export const GET = () => new Response();');
		await expect(assembleOperationApi(root, spec.factory)).rejects.toThrow(
			/Refusing to replace ungenerated Operation API source/
		);
		expect(readFileSync(route, 'utf8')).toContain('new Response');
		rmSync(route);

		const migration = join(root, OPERATION_MIGRATION_PATH);
		mkdirSync(join(migration, '..'), { recursive: true });
		writeFileSync(migration, 'CREATE TABLE custom_ops (id TEXT);');
		await expect(assembleOperationApi(root, spec.factory)).rejects.toThrow(
			/Refusing to replace ungenerated Operation API source: packages\/hub\/db\/migrations\/0012-hub-operations\.sql/
		);
		expect(readFileSync(migration, 'utf8')).toContain('custom_ops');
	});
});

test.each([
	['/home', 'ReadOverviewStatus', 'read-overview-status', '/api/status/overview'],
	['/tasks', 'ReadTasks', 'read-tasks', '/api/tasks'],
	['/tasks/:id', 'ReadTaskDetail', 'read-task-detail', '/api/tasks/:id'],
	['/reminders', 'ReadReminders', 'read-reminders', '/api/reminders'],
	['/agents', 'ReadAgents', 'read-agents', '/api/agents'],
	['/projects', 'ListProjects', 'list-projects', '/api/projects'],
	['/projects/:id', 'ReadProject', 'read-project', '/api/projects/:projectId'],
	['/scheduled', 'ReadScheduled', 'read-scheduled', '/api/scheduled'],
	['/plans', 'ReadPlans', 'read-plans', '/api/plans'],
	['/plans/:id', 'ReadPlans', 'read-plans', '/api/plans'],
	['/settings', 'ReadSession', 'read-session', '/api/auth/status'],
	['/vault', 'ReadRequests', 'read-requests', '/api/vault/requests'],
	['/needs-you', 'ReadOpenAsks', 'read-open-asks', '/api/needs-you']
])('resolves %s to its read operation even before discovery', (route, factory, step, apiPath) => {
	const empty = { factories: [], endpoints: [] };
	expect(resolveRouteDestination(route, empty)).toMatchObject({ factory, step, apiRequest: 'GET ' + apiPath });
	const field = { kind: 'field' as const, factory, step, label: 'Home' };
	expect(resolveStepApiRequest(field, empty)).toBe('GET ' + apiPath);
});
