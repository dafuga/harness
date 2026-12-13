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
	expect(projection.endpoints.map((e) => `${e.method} ${e.path}`)).toEqual([
		'GET /api/hub-home',
		'GET /api/hub-home/chat',
		'POST /api/hub-home/chat',
		'GET /api/hub-home/design',
		'GET /api/hub-home/doc',
		'GET /api/hub-personal',
		'POST /api/hub-personal',
		'GET /api/outgoing-drafts',
		'POST /api/outgoing-drafts',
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
