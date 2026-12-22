// @harness-uid u_tw7jbalogk
import { checkAccess } from '@dafuga01/factory-runtime/modules/checkAccess';
import { PrototypesFactory } from './PrototypesFactory';
import {
	MAX_PROTOTYPE_IMPORT_JSON_BYTES,
	PrototypeBundleRepository
} from '../../repositories/projects-sessions/PrototypeBundleRepository';
import type {
	PrototypeImportsDeps,
	VerifiedPrototypeSession
} from '../../repositories/projects-sessions/PrototypeBundleRepository.types';
import { hubHttpFailure } from '../../routes/api/[...path]/hub-api-controller/hubHttp';
import { readOverviewText } from '../../routes/api/tracker-overview/trackerOverviewBody';

const access = checkAccess({
	who: 'owner',
	allow: [{ kind: 'browser' }, { kind: 'native', resource: 'projects' }]
});
const IMPORTS_PATH = '/api/prototypes/imports';
const MAX_NATIVE_COMMENT_JSON_BYTES = 65_536;

const access = checkAccess({
	who: 'owner',
	allow: [{ kind: 'browser' }, { kind: 'native', resource: 'projects' }]
});

function privateHeaders(): Record<string, string> {
	return {
		'Cache-Control': 'private, no-store',
		'Referrer-Policy': 'no-referrer',
		'X-Content-Type-Options': 'nosniff'
	};
}

function reply(body: unknown, status = 200): Response {
	return Response.json(body, { status, headers: privateHeaders() });
}

async function readAction(request: Request, maxBytes: number) {
	const text = await readOverviewText(request, maxBytes);
	let raw: unknown;
	try {
		raw = JSON.parse(text);
	} catch {
		return null;
	}
	const parsed = PrototypesFactory.importAction.safeParse(raw);
	return parsed.success ? parsed.data : null;
}

function parseProjectParam(url: URL): string | null {
	const values = url.searchParams.getAll('project');
	return values.length === 1
		? (PrototypesFactory.importProject.safeParse(values[0]).data ?? null)
		: null;
}

function parseRevisionParam(url: URL): string | null {
	const values = url.searchParams.getAll('revision');
	return values.length === 1
		? (PrototypesFactory.importRevision.safeParse(values[0]).data ?? null)
		: null;
}

async function handleGet(url: URL, request: Request, repo: PrototypeBundleRepository) {
	if (request.body !== null) return reply({ error: 'invalid-input' }, 400);
	if (url.search === '') return reply({ projects: await repo.listProjects() });
	const project = parseProjectParam(url);
	if (!project) return reply({ error: 'invalid-input' }, 400);
	if (url.searchParams.size === 1) return reply(await repo.readProject(project));
	if (url.searchParams.size !== 2) return reply({ error: 'invalid-input' }, 400);
	if (url.searchParams.getAll('history').length === 1 && url.searchParams.get('history') === '1')
		return reply(await repo.listRevisions(project));
	const revision = parseRevisionParam(url);
	return revision
		? reply(await repo.readRevision(project, revision))
		: reply({ error: 'invalid-input' }, 400);
}

async function handlePost(
	url: URL,
	request: Request,
	session: VerifiedPrototypeSession,
	repo: PrototypeBundleRepository
) {
	if (url.search !== '') return reply({ error: 'invalid-input' }, 400);
	if (session.kind === 'browser' && request.headers.get('origin') !== url.origin)
		return reply({ error: 'origin-denied' }, 403);
	const limit =
		session.kind === 'native' ? MAX_NATIVE_COMMENT_JSON_BYTES : MAX_PROTOTYPE_IMPORT_JSON_BYTES;
	const action = await readAction(request, limit);
	if (!action) return reply({ error: 'invalid-input' }, 400);
	if (action.action === 'import') {
		if (session.kind !== 'browser') return reply({ error: 'forbidden' }, 403);
		return reply(await repo.importRevision(action));
	}
	return reply(await repo.recordComment(action, session.actor.id));
}

function isImportsMethod(method: string): boolean {
	return method === 'GET' || method === 'POST';
}

async function authorizeImports(
	request: Request,
	url: URL,
	deps: PrototypeImportsDeps
): Promise<VerifiedPrototypeSession | Response> {
	const ownerId = deps.ownerId?.trim();
	if (!ownerId || url.pathname !== IMPORTS_PATH) return reply({ error: 'not-found' }, 404);
	const session = deps.sessions ? await deps.sessions.resolve(request) : null;
	if (!session) return reply({ error: 'session-required' }, 401);
	if (!access(session, ownerId).allowed) return reply({ error: 'forbidden' }, 403);
	if (!isImportsMethod(request.method)) return reply({ error: 'method-denied' }, 405);
	return session;
}

/** Handles owner-only private prototype imports and revision-pinned comments via CACHE R2. */
export async function servePrototypeImports(
	request: Request,
	deps: PrototypeImportsDeps
): Promise<Response> {
	try {
		const url = new URL(request.url);
		const auth = await authorizeImports(request, url, deps);
		if (auth instanceof Response) return auth;
		if (!deps.bucket) return reply({ error: 'unavailable' }, 503);
		const repo = new PrototypeBundleRepository({
			bucket: deps.bucket,
			ownerId: auth.actor.id,
			now: deps.now
		});
		if (request.method === 'GET') return await handleGet(url, request, repo);
		return await handlePost(url, request, auth, repo);
	} catch (error) {
		const failure = hubHttpFailure(error);
		for (const [key, value] of Object.entries(privateHeaders())) failure.headers.set(key, value);
		return failure;
	}
}
