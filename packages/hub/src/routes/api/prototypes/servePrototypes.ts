import { env } from '$env/dynamic/private';
import { hubEnvConfig } from '../../../configs/development-tooling/hubEnvConfig';
import type { HubApiFactoryEvent } from '../../../lib/factories/hubApiFactoryDispatch.types';
import { PrototypesFactory } from '../../../lib/factories/PrototypesFactory';
import { PrototypesServerFactory } from '../../../lib/factories/PrototypesServerFactory';
import {
	MAX_PROTOTYPE_IMPORT_JSON_BYTES,
	PrototypeBundleRepository
} from '../../../repositories/projects-sessions/PrototypeBundleRepository';
import type {
	PrototypeImportsDeps,
	VerifiedPrototypeSession
} from '../../../repositories/projects-sessions/PrototypeBundleRepository.types';
import { hubHttpFailure } from '../[...path]/hub-api-controller/hubHttp';
import { hubRuntime } from '../[...path]/hubRuntime';
import { readOverviewText } from '../tracker-overview/trackerOverviewBody';
import { overviewSessions } from '../tracker-overview/trackerOverviewPolicy';

const IMPORTS_PATH = '/api/prototypes/imports';
const MAX_NATIVE_COMMENT_JSON_BYTES = 65_536;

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

function hasAllowedScope(session: VerifiedPrototypeSession): boolean {
	return (
		session.kind === 'browser' || (session.kind === 'native' && session.resource === 'projects')
	);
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

async function handleGet(url: URL, request: Request, repo: PrototypeBundleRepository) {
	if (request.body !== null) return reply({ error: 'invalid-input' }, 400);
	if (url.search === '') return reply({ projects: await repo.listProjects() });
	if (url.searchParams.size !== 1 || !url.searchParams.has('project'))
		return reply({ error: 'invalid-input' }, 400);
	const project = PrototypesFactory.importProject.safeParse(url.searchParams.get('project')).data;
	if (!project) return reply({ error: 'invalid-input' }, 400);
	return reply(await repo.readProject(project));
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
	if (session.actor.id !== ownerId || !hasAllowedScope(session))
		return reply({ error: 'forbidden' }, 403);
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

export function servePrototypes({ request, platform, params }: HubApiFactoryEvent) {
	const config = hubEnvConfig({ ...env, ...platform?.env });
	if (params?.plan === 'imports') {
		return servePrototypeImports(request, {
			ownerId: config.HARNESS_TRACKER_OVERVIEW_OWNER_ACTOR_ID,
			sessions: overviewSessions(config),
			bucket: config.CACHE,
			now: () => Date.now()
		});
	}
	const runtime = hubRuntime(config);
	return new PrototypesServerFactory(runtime).serve(request, params?.plan);
}
