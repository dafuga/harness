import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import { projectHubRealTypes } from '../src/commands/development-tooling/factory-command/factoryHubRealTypes';
import type {
	HubFieldProjection,
	HubRealTypesProjection,
	HubTypeProjection
} from '../src/commands/development-tooling/factory-command/factoryHubRealTypes.types';

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');

function field(fields: HubFieldProjection[], name: string): HubFieldProjection {
	const found = fields.find((f) => f.name === name);
	if (!found) throw new Error('missing field ' + name);
	return found;
}

let cached: HubRealTypesProjection | undefined;
function hub(): HubRealTypesProjection {
	cached ??= projectHubRealTypes(repoRoot);
	return cached;
}

type AnyProjection = HubTypeProjection | null | undefined;
function fieldsOf(type: AnyProjection): HubFieldProjection[] {
	return type?.fields ?? [];
}
function variantsOf(type: AnyProjection) {
	return type?.variants ?? [];
}
function variantOf(type: AnyProjection, name: string) {
	const hit = variantsOf(type).find((v) => v.name === name);
	if (!hit) throw new Error('missing variant ' + name);
	return hit;
}

function endpointAt(method: string, path: string) {
	const hit = hub().endpoints.find((e) => e.method === method && e.path === path);
	if (!hit) throw new Error('missing endpoint ' + method + ' ' + path);
	return hit;
}

test('projects actual Hub home and chat signed-in types', () => {
	const projection = hub();
	expect(projection.version).toBe(1);
	expect(projection.unresolved).toEqual([]);
	const coreEntries = new Set([
		'packages/hub/src/components/projects-sessions/hubHomeClient.ts',
		'packages/hub/src/components/projects-sessions/hubHomeReads.ts',
		'packages/hub/src/components/projects-sessions/hubHomeSource.svelte.ts',
		'packages/hub/src/components/projects-sessions/hubPersonalClient.svelte.ts',
		'packages/hub/src/components/projects-sessions/hubProjectPartsClient.ts',
		'packages/hub/src/routes/browserProjects.ts',
		'packages/hub/src/routes/tracker-overview/overviewClient.ts'
	]);
	const coreEndpoints = projection.endpoints.filter((e) =>
		e.sourceFiles.some((f) => coreEntries.has(f))
	);
	expect(coreEndpoints.map((e) => `${e.method} ${e.path}`)).toEqual([
		'GET /api/github/repositories',
		'GET /api/github/status',
		'GET /api/hub-home',
		'GET /api/hub-home/chat',
		'POST /api/hub-home/chat',
		'GET /api/hub-home/design',
		'GET /api/hub-home/doc',
		'GET /api/hub-personal',
		'POST /api/hub-personal',
		'GET /api/outgoing-drafts',
		'POST /api/outgoing-drafts',
		'GET /api/projects',
		'POST /api/projects',
		'GET /api/projects/:projectId',
		'POST /api/projects/:projectId/invitations',
		'POST /api/projects/:projectId/invitations/:invitationId/accept',
		'GET /api/projects/:projectId/members',
		'GET /api/projects/:projectId/parts/components',
		'GET /api/projects/:projectId/parts/components/:partId',
		'GET /api/projects/:projectId/parts/factories',
		'GET /api/projects/:projectId/parts/factories/:partId',
		'GET /api/projects/:projectId/parts/overview',
		'GET /api/projects/:projectId/parts/pages',
		'GET /api/projects/:projectId/parts/pages/:partId',
		'GET /api/projects/:projectId/proof',
		'GET /api/tracker-overview'
	]);
	const home = endpointAt('GET', '/api/hub-home');
	expect(home.response.name).toBe('ReadHomeResult');
	expect(field(home.response.fields, 'granted')).toMatchObject({
		optional: false,
		typeText: 'boolean'
	});
	expect(field(home.response.fields, 'transient')).toMatchObject({ optional: true });
	const snapshot = field(home.response.fields, 'snapshot');
	expect(snapshot.typeText).toBe('OwnerHomeSnapshot | null');
	const owner = variantOf(snapshot.type, 'OwnerHomeSnapshot');
	expect(field(owner.fields, 'agents').typeText).toBe('HomeAgent[]');
	expect(field(owner.fields, 'plans').typeText).toBe('HomePlan[]');

	const chatPost = endpointAt('POST', '/api/hub-home/chat');
	expect(chatPost.request?.name).toBe('HomeChatInput');
	expect(field(fieldsOf(chatPost.request), 'kind').typeText).toContain('"reminder-snooze"');
	expect(field(fieldsOf(chatPost.request), 'runId')).toMatchObject({ optional: true });
	expect(chatPost.response.name).toBe('HomeChatReceipt');
	const status = field(chatPost.response.fields, 'status');
	expect(status.typeText).toBe('HomeChatStatus');
	expect(variantsOf(status.type).map((v) => v.text)).toContain('"queued"');
	const chatGet = endpointAt('GET', '/api/hub-home/chat');
	expect(field(fieldsOf(chatGet.query), 'id')).toMatchObject({
		typeText: 'string',
		optional: false
	});
	expect(endpointAt('GET', '/api/hub-home/design').response.name).toBe('DesignCanvasData');
	expect(endpointAt('GET', '/api/hub-home/doc').response.name).toBe('TrackerAttachmentDocument');
}, 120_000);

test('projects actual Hub project parts endpoints', () => {
	const overview = endpointAt('GET', '/api/projects/:projectId/parts/overview');
	expect(overview.response.name).toBe('ExplorerOverview');
	expect(field(overview.response.fields, 'counts')).toBeTruthy();
	expect(field(overview.response.fields, 'changedParts')).toBeTruthy();
	const pages = endpointAt('GET', '/api/projects/:projectId/parts/pages');
	expect(pages.response.name).toBe('ExplorerPageSummary[]');
	expect(field(variantOf(pages.response, 'ExplorerPageSummary').fields, 'title')).toBeTruthy();
	const pageDetail = endpointAt('GET', '/api/projects/:projectId/parts/pages/:partId');
	expect(pageDetail.response.name).toBe('ExplorerPageDetail');
	expect(field(pageDetail.response.fields, 'composition')).toBeTruthy();
	expect(field(pageDetail.response.fields, 'factoryCallouts')).toBeTruthy();
	const componentDetail = endpointAt('GET', '/api/projects/:projectId/parts/components/:partId');
	expect(componentDetail.response.name).toBe('ExplorerComponentDetail');
	expect(field(componentDetail.response.fields, 'usage')).toBeTruthy();
	const factories = endpointAt('GET', '/api/projects/:projectId/parts/factories');
	expect(factories.response.name).toBe('ExplorerFactorySummary[]');
	expect(
		field(variantOf(factories.response, 'ExplorerFactorySummary').fields, 'stepCount')
	).toBeTruthy();
	const factoryDetail = endpointAt('GET', '/api/projects/:projectId/parts/factories/:partId');
	expect(factoryDetail.response.name).toBe('ExplorerFactoryDetail');
	expect(field(factoryDetail.response.fields, 'steps')).toBeTruthy();
}, 120_000);

test('projects actual Hub personal, outgoing and tracker types', () => {
	const personal = endpointAt('GET', '/api/hub-personal');
	expect(personal.response.name).toBe('PersonalWorkspaceSnapshot');
	expect(personal.response.fields.map((f) => f.name)).toContain('agents');

	const personalPost = endpointAt('POST', '/api/hub-personal');
	expect(personalPost.request?.kind).toBe('union');
	expect(variantsOf(personalPost.request).map((v) => v.name)).toContain('set-scope');
	const draftEdit = variantOf(personalPost.request, 'draft-edit');
	expect(draftEdit.fields.map((f) => f.name)).toEqual(['action', 'id', 'revision', 'body']);
	expect(field(draftEdit.fields, 'action').typeText).toBe('"draft-edit"');

	expect(endpointAt('GET', '/api/outgoing-drafts').response.name).toBe('HomeOutgoingDraft[]');
	const outgoingPost = endpointAt('POST', '/api/outgoing-drafts');
	expect(outgoingPost.request?.name).toBe('HomeOutgoingAction');
	expect(outgoingPost.request?.kind).toBe('union');

	const tracker = endpointAt('GET', '/api/tracker-overview');
	expect(tracker.response.name).toBe('OverviewSnapshot');
	const ready = variantsOf(tracker.response).find((v) => v.text.includes('"ready"'));
	expect(ready?.fields.map((f) => f.name)).toEqual([
		'status',
		'projects',
		'machines',
		'liveSessions'
	]);
}, 120_000);

test('is deterministic across calls on the actual Hub', () => {
	const first = projectHubRealTypes(repoRoot);
	const second = projectHubRealTypes(repoRoot);
	expect(JSON.stringify(second)).toBe(JSON.stringify(first));
}, 180_000);

function tempClient(body: string) {
	const root = mkdtempSync(join(tmpdir(), 'hub-real-types-'));
	try {
		writeFileSync(join(root, 'client.ts'), body);
		return projectHubRealTypes(root, { entryFiles: ['client.ts'] });
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
}
const api =
	'interface BrowserApi { get<T>(p: string, q?: object): Promise<T>; send<T>(m: string, p: string, b?: unknown): Promise<T> }\n';
const CODE = expect.objectContaining({ code: 'HUB_REAL_TYPES_UNRESOLVED' });

test('fails closed on a dynamic path', () => {
	const body =
		api + 'declare function f(p: string): Promise<{ a: string }>; api.get<{ a: string }>(p);\n';
	expect(() => tempClient(body)).toThrowError(CODE);
});

test('fails closed on an undeclared response type', () => {
	expect(() => tempClient(api + "api.get<Missing>('/api/x');\n")).toThrowError(CODE);
});

test('fails closed when a response field is any', () => {
	expect(() => tempClient(api + "interface R { a: any }\napi.get<R>('/api/x');\n")).toThrowError(
		CODE
	);
});

test('fails closed on conflicting duplicate endpoints', () => {
	const body =
		api +
		"interface A { a: string } interface B { b: string }\napi.get<A>('/api/x');\napi.get<B>('/api/x');\n";
	expect(() => tempClient(body)).toThrowError(CODE);
});

test('projects task endpoint paths and data types from typed client calls', () => {
	const body =
		api +
		'interface Task { id: string; title: string; latestNote: string | null } interface Receipt { id: string; status: "queued" }\n' +
		'async function list(api: BrowserApi) { return api.get<Task[]>("/api/tasks"); }\n' +
		'async function detail(api: BrowserApi, id: string) { return api.get<Task>(`/api/tasks/${encodeURIComponent(id)}`); }\n' +
		'async function control(api: BrowserApi, id: string, requestId: string) { return api.send<Receipt>("POST", `/api/tasks/${encodeURIComponent(id)}/control`, { action: "pause", requestId }); }\n' +
		'async function chat(api: BrowserApi, id: string, requestId: string) { return api.send<Receipt>("POST", `/api/tasks/${encodeURIComponent(id)}/chat`, { message: "hello", requestId }); }';
	const projection = tempClient(body);
	expect(projection.endpoints.map((endpoint) => `${endpoint.method} ${endpoint.path}`)).toEqual([
		'GET /api/tasks',
		'GET /api/tasks/:id',
		'POST /api/tasks/:id/chat',
		'POST /api/tasks/:id/control'
	]);
	expect(
		projection.endpoints.find((endpoint) => endpoint.path === '/api/tasks')?.response
	).toMatchObject({
		kind: 'array',
		variants: [expect.objectContaining({ name: 'Task' })]
	});
});

test('projects actual browserProjects ListProjects and ReadProject types', () => {
	const list = endpointAt('GET', '/api/projects');
	expect(list.sourceFiles).toContain('packages/hub/src/routes/browserProjects.ts');
	expect(list.response.kind).toBe('array');
	expect(list.response.name).toBe('ProjectSummary[]');
	const summaryItem = variantOf(list.response, 'ProjectSummary');
	expect(field(summaryItem.fields, 'id').typeText).toBe('string');
	expect(field(summaryItem.fields, 'name').typeText).toBe('string');
	expect(field(summaryItem.fields, 'role').typeText).toBe('Role');

	const detail = endpointAt('GET', '/api/projects/:projectId');
	expect(detail.sourceFiles).toContain('packages/hub/src/routes/browserProjects.ts');
	expect(detail.response.kind).toBe('interface');
	expect(detail.response.name).toBe('ProjectSummary');
	expect(field(detail.response.fields, 'id').typeText).toBe('string');
	expect(field(detail.response.fields, 'name').typeText).toBe('string');
	expect(field(detail.response.fields, 'role').typeText).toBe('Role');
}, 120_000);

test('resolves const arrow path helper base(projectId) safely and fails closed on unsafe helpers', () => {
	const ok = tempClient(
		api +
			'interface ProjectSummary { id: string; name: string } interface Member { actorId: string }\n' +
			'const base = (projectId: string) => `/api/projects/${encodeURIComponent(projectId)}`;\n' +
			'export function client(api: BrowserApi) {\n' +
			'  return {\n' +
			'    get: (projectId: string) => api.get<ProjectSummary>(base(projectId)),\n' +
			'    members: (projectId: string) => api.get<Member[]>(`${base(projectId)}/members`)\n' +
			'  };\n' +
			'}\n'
	);
	expect(ok.endpoints.map((e) => `${e.method} ${e.path}`)).toEqual([
		'GET /api/projects/:projectId',
		'GET /api/projects/:projectId/members'
	]);
	expect(ok.endpoints[0]?.response.name).toBe('ProjectSummary');

	expect(() =>
		tempClient(
			api +
				'interface ProjectSummary { id: string }\n' +
				'let base = (projectId: string) => `/api/projects/${encodeURIComponent(projectId)}`;\n' +
				'export const get = (api: BrowserApi, projectId: string) => api.get<ProjectSummary>(base(projectId));\n'
		)
	).toThrowError(CODE);

	expect(() =>
		tempClient(
			api +
				'interface ProjectSummary { id: string }\n' +
				'declare function dyn(): string;\n' +
				'const base = (projectId: string) => `/api/projects/${encodeURIComponent(projectId)}`;\n' +
				'export const get = (api: BrowserApi) => api.get<ProjectSummary>(base(dyn()));\n'
		)
	).toThrowError(CODE);

	expect(() =>
		tempClient(
			api +
				'interface ProjectSummary { id: string }\n' +
				'const base = (projectId: string) => { const p = projectId; return `/api/projects/${encodeURIComponent(p)}`; };\n' +
				'export const get = (api: BrowserApi, projectId: string) => api.get<ProjectSummary>(base(projectId));\n'
		)
	).toThrowError(CODE);
});
