import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { expect, test } from 'vitest';
import {
	assembleFeedbackApi,
	FEEDBACK_SERVER_DIR,
	FEEDBACK_SERVER_ROUTE,
	isFeedbackApiFactory
} from '../src/commands/development-tooling/factory-command/feedbackApiAssembly';
import {
	FEEDBACK_CLIENT_PATH,
	FEEDBACK_STEP_REL_PATH
} from '../src/commands/development-tooling/factory-command/feedbackApiClientSource';
import { projectHubRealTypes } from '../src/commands/development-tooling/factory-command/factoryHubRealTypes';

const REAL_STEP_SOURCE = readFileSync(join(process.cwd(), FEEDBACK_STEP_REL_PATH), 'utf8');
const VALID_PNG = 'data:image/png;base64,iVBORw0KGgo=';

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

function seedValidServer(root: string): void {
	writeFixtureFile(
		root,
		FEEDBACK_SERVER_ROUTE,
		`import { serveFeedback } from './feedbackPolicy';
export const POST = ({ request }: { request: Request }) => serveFeedback(request);`
	);
	writeFixtureFile(
		root,
		`${FEEDBACK_SERVER_DIR}/feedbackInput.ts`,
		`export const FEEDBACK_PATH = '/api/feedback';
export const FEEDBACK_MAX_NOTE_CHARS = 2000;
export const FEEDBACK_MAX_PATH_CHARS = 512;
const PNG_DATA_URL_PREFIX = 'data:image/png;base64,';
const PATHNAME_PATTERN = /^\\/(?!\\/)[^\\s?#]*$/;
export function isPathnameOnly(value: string): boolean { return PATHNAME_PATTERN.test(value); }
export function parseFeedbackInput(raw: { screenshot: string; note: string; path: string }) { return raw; }`
	);
	writeFixtureFile(
		root,
		`${FEEDBACK_SERVER_DIR}/feedbackPolicy.ts`,
		`export async function serveFeedback(request: Request): Promise<Response> {
	const session = await overviewSessions().resolve(request);
	if (!session) return Response.json({ error: 'session-required' }, { status: 401 });
	if (session.kind !== 'browser' || session.resource !== 'projects') return Response.json({ error: 'forbidden' }, { status: 403 });
	const attachment = { id: 'att-1', kind: 'doc' as const, title: 'Hub feedback screenshot', bytes: 128 };
	return Response.json({ ok: true, id: 'fb-1', status: 'queued', attachment }, { status: 202 });
}
function overviewSessions() { return { resolve: async (_r: Request) => ({ kind: 'browser', resource: 'projects' }) }; }`
	);
}

async function withFixture(
	setup: (root: string) => void,
	run: (root: string) => void | Promise<void>
): Promise<void> {
	const root = mkdtempSync(join(tmpdir(), 'feedback-api-assembly-'));
	try {
		setup(root);
		await run(root);
	} finally {
		rmSync(root, { recursive: true, force: true });
	}
}

test('identifies SubmitFeedback as the feedback API factory', () => {
	expect(isFeedbackApiFactory('SubmitFeedback')).toBe(true);
	expect(isFeedbackApiFactory('ReadTasks')).toBe(false);
});

test('blocks when built SubmitFeedback step is missing and does not fabricate files', async () => {
	await withFixture(
		() => {},
		async (root) => {
			const result = await assembleFeedbackApi(root);
			expect(result).toMatchObject({
				status: 'blocked',
				serverStatus: 'missing',
				files: [],
				reason: expect.stringContaining('SubmitFeedback.submit-feedback')
			});
			expect(existsSync(join(root, FEEDBACK_CLIENT_PATH))).toBe(false);
			expect(existsSync(join(root, FEEDBACK_SERVER_DIR))).toBe(false);
		}
	);
});

test('blocks when built SubmitFeedback step lacks expected entrypoint or POST /api/feedback contract', async () => {
	await withFixture(
		(root) => {
			writeFixtureFile(
				root,
				FEEDBACK_STEP_REL_PATH,
				'export async function wrongName() { return {}; }'
			);
		},
		async (root) => {
			const result = await assembleFeedbackApi(root);
			expect(result).toMatchObject({
				status: 'blocked',
				serverStatus: 'missing',
				files: [],
				reason: expect.stringContaining('executeSubmitFeedback')
			});
			expect(existsSync(join(root, FEEDBACK_CLIENT_PATH))).toBe(false);
		}
	);
});

test('separates missing server status while emitting typed client without fabricating server', async () => {
	await withFixture(
		(root) => {
			writeFixtureFile(root, FEEDBACK_STEP_REL_PATH, REAL_STEP_SOURCE);
			seedBrowserApiTypes(root);
		},
		async (root) => {
			const result = await assembleFeedbackApi(root);
			expect(result).toMatchObject({
				status: 'client-ready-server-missing',
				serverStatus: 'missing',
				files: [FEEDBACK_CLIENT_PATH],
				reason: expect.stringContaining('not fabricated')
			});
			expect(existsSync(join(root, FEEDBACK_CLIENT_PATH))).toBe(true);
			expect(existsSync(join(root, FEEDBACK_SERVER_DIR))).toBe(false);

			// Idempotent re-generation preserves status and marker.
			expect(await assembleFeedbackApi(root)).toMatchObject({
				status: 'client-ready-server-missing',
				serverStatus: 'missing',
				files: [FEEDBACK_CLIENT_PATH]
			});
		}
	);
});

test('returns ready when built step and real POST /api/feedback server contract are both valid', async () => {
	await withFixture(
		(root) => {
			writeFixtureFile(root, FEEDBACK_STEP_REL_PATH, REAL_STEP_SOURCE);
			seedBrowserApiTypes(root);
			seedValidServer(root);
		},
		async (root) => {
			const serverBefore = readFileSync(join(root, FEEDBACK_SERVER_ROUTE), 'utf8');
			const result = await assembleFeedbackApi(root);
			expect(result).toEqual({
				status: 'ready',
				serverStatus: 'valid',
				files: [FEEDBACK_CLIENT_PATH]
			});
			expect(readFileSync(join(root, FEEDBACK_SERVER_ROUTE), 'utf8')).toBe(serverBefore);
		}
	);
});

test('blocks when existing server route violates the real POST /api/feedback contract', async () => {
	await withFixture(
		(root) => {
			writeFixtureFile(root, FEEDBACK_STEP_REL_PATH, REAL_STEP_SOURCE);
			writeFixtureFile(
				root,
				FEEDBACK_SERVER_ROUTE,
				'export const GET = () => Response.json({ ok: false });'
			);
		},
		async (root) => {
			const result = await assembleFeedbackApi(root);
			expect(result.status).toBe('blocked');
			expect(result.serverStatus).toBe('invalid');
			expect(result.files).toEqual([]);
			expect(result.serverIssues?.length).toBeGreaterThan(0);
			expect(result.serverIssues?.join('\n')).toContain('POST handler');
			expect(existsSync(join(root, FEEDBACK_CLIENT_PATH))).toBe(false);
		}
	);
});

test('refuses to replace ungenerated feedbackClient.ts', async () => {
	await withFixture(
		(root) => {
			writeFixtureFile(root, FEEDBACK_STEP_REL_PATH, REAL_STEP_SOURCE);
			writeFixtureFile(root, FEEDBACK_CLIENT_PATH, 'export const custom = true;\n');
		},
		async (root) => {
			await expect(assembleFeedbackApi(root)).rejects.toThrow(
				/Refusing to replace ungenerated Feedback API source/
			);
			expect(readFileSync(join(root, FEEDBACK_CLIENT_PATH), 'utf8')).toContain('custom = true');
		}
	);
});

test('generated feedbackClient.ts projects exact POST /api/feedback request and response types via TS checker', async () => {
	await withFixture(
		(root) => {
			writeFixtureFile(root, FEEDBACK_STEP_REL_PATH, REAL_STEP_SOURCE);
			seedBrowserApiTypes(root);
			seedValidServer(root);
		},
		async (root) => {
			const result = await assembleFeedbackApi(root);
			expect(result.status).toBe('ready');

			const projection = projectHubRealTypes(root, { entryFiles: [FEEDBACK_CLIENT_PATH] });
			expect(projection.endpoints).toHaveLength(1);
			const ep = projection.endpoints[0];
			expect(ep?.method).toBe('POST');
			expect(ep?.path).toBe('/api/feedback');
			expect(ep?.request?.fields).toEqual([
				{ name: 'screenshot', optional: false, typeText: 'string' },
				{ name: 'note', optional: false, typeText: 'string' },
				{ name: 'path', optional: false, typeText: 'string' }
			]);
			expect(ep?.response?.fields.map((f) => [f.name, f.optional, f.typeText])).toEqual([
				['ok', false, 'true'],
				['id', false, 'string'],
				['status', false, '"created" | "queued"'],
				['attachment', false, 'FeedbackAttachmentSummary']
			]);
		}
	);
});

test('generated submitFeedback uses real SubmitFeedback step, defaults blank note, enforces pathname-only and PNG safety', async () => {
	await withFixture(
		(root) => {
			writeFixtureFile(root, FEEDBACK_STEP_REL_PATH, REAL_STEP_SOURCE);
			seedBrowserApiTypes(root);
			seedValidServer(root);
		},
		async (root) => {
			await assembleFeedbackApi(root);
			const clientMod = (await import(
				pathToFileURL(join(root, FEEDBACK_CLIENT_PATH)).href
			)) as {
				submitFeedback: (
					api: unknown,
					input: { screenshot: string; note?: string; path: string }
				) => Promise<unknown>;
			};

			const calls: Array<{ method: string; path: string; body: unknown }> = [];
			const receipt = {
				ok: true as const,
				id: 'fb-123',
				status: 'queued' as const,
				attachment: { id: 'doc-1', kind: 'doc' as const, title: 'Hub feedback screenshot', bytes: 256 }
			};
			const api = {
				get: async () => {
					throw new Error('unexpected get');
				},
				send: async <T>(method: 'POST' | 'DELETE', path: string, body?: unknown): Promise<T> => {
					calls.push({ method, path, body });
					return receipt as T;
				}
			};

			// Optional / blank note defaults to "Screenshot feedback".
			const res1 = await clientMod.submitFeedback(api as never, {
				screenshot: VALID_PNG,
				path: '/preview/tasks'
			});
			expect(res1).toEqual(receipt);
			expect(calls[0]).toEqual({
				method: 'POST',
				path: '/api/feedback',
				body: { screenshot: VALID_PNG, note: 'Screenshot feedback', path: '/preview/tasks' }
			});

			// Explicit note is trimmed and control characters are stripped.
			await clientMod.submitFeedback(api as never, {
				screenshot: VALID_PNG,
				note: '  Button\u0007 misaligned  ',
				path: '/tasks'
			});
			expect(calls[1]).toEqual({
				method: 'POST',
				path: '/api/feedback',
				body: { screenshot: VALID_PNG, note: 'Button misaligned', path: '/tasks' }
			});

			// Invalid paths (origin, protocol-relative, query, hash, whitespace) are rejected without calling api.send.
			for (const badPath of [
				'https://example.com/tasks',
				'//example.com/tasks',
				'/tasks?secret=1',
				'/tasks#section',
				'/tasks bad',
				'tasks',
				''
			]) {
				await expect(
					clientMod.submitFeedback(api as never, { screenshot: VALID_PNG, path: badPath })
				).rejects.toThrow(/path/i);
			}

			// Invalid screenshots (non-PNG, bad magic bytes, bad base64) are rejected without calling api.send.
			for (const badShot of [
				'data:image/jpeg;base64,iVBORw0KGgo=',
				'data:image/png;base64,AAAAAAAAAAAA',
				'data:image/png;base64,not-base64!'
			]) {
				await expect(
					clientMod.submitFeedback(api as never, { screenshot: badShot, path: '/tasks' })
				).rejects.toThrow(/screenshot/i);
			}

			// Oversized note is rejected without calling api.send.
			await expect(
				clientMod.submitFeedback(api as never, {
					screenshot: VALID_PNG,
					note: 'x'.repeat(2001),
					path: '/tasks'
				})
			).rejects.toThrow(/2000/);

			expect(calls).toHaveLength(2);
		}
	);
});
