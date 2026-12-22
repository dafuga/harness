import { checkAccess } from '@dafuga01/factory-runtime/modules/checkAccess';
import { env } from '$env/dynamic/private';
import { hubEnvConfig } from '../../configs/development-tooling/hubEnvConfig';
import { overviewSessions } from '../../routes/api/tracker-overview/trackerOverviewPolicy';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { json } from '@sveltejs/kit';
import type { ExploreGitSnapshot } from '../explorer/explorerGitSnapshot';
import { readLiveProjectParts } from '../explorer/readLiveProjectParts';
import type { HubApiFactoryEvent } from './hubApiFactoryDispatch.types';

const SAFE_PNG_RE = /^[a-z0-9-]+\.png$/;

declare const __HUB_CATALOG__: {
	snapshot: ReturnType<typeof readLiveProjectParts>;
	images: Record<string, string>;
	gitSnapshot?: ExploreGitSnapshot | null;
};

const headers = { 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' };

/** The Harness list itself is the owner's only, on any of their sessions. */
const harnessList = checkAccess({ who: 'owner', allow: [{ kind: 'browser' }, { kind: 'native' }] });
const nativeList = checkAccess({ who: 'owner', allow: [{ kind: 'native', resource: 'projects' }] });

export async function explorerAllowed({ request, platform }: HubApiFactoryEvent) {
	const config = hubEnvConfig({ ...env, ...platform?.env });
	if (import.meta.env.DEV && !platform && !config.HARNESS_ENVIRONMENT) return true;
	const owner = config.HARNESS_TRACKER_OVERVIEW_OWNER_ACTOR_ID;
	if (!owner) return false;
	const session = await overviewSessions(config)?.resolve(request);
	return harnessList(session, owner).allowed;
}

export function projectCatalog() {
	return typeof __HUB_CATALOG__ === 'undefined' ? readLiveProjectParts() : __HUB_CATALOG__.snapshot;
}

export function projectGitSnapshot(): ExploreGitSnapshot | null {
	return typeof __HUB_CATALOG__ === 'undefined' ? null : (__HUB_CATALOG__.gitSnapshot ?? null);
}

export async function serveExplorePartsRoute(event: HubApiFactoryEvent) {
	if (!(await explorerAllowed(event))) return new Response(null, { status: 404, headers });
	return serveExploreParts();
}

function findSnapDir(startDir: string): string | null {
	let dir = resolve(startDir);
	for (let i = 0; i < 6; i++) {
		const candidate = join(dir, 'design-snapshots', '2026-12-18-built');
		if (existsSync(candidate)) return candidate;
		const parent = resolve(dir, '..');
		if (parent === dir) break;
		dir = parent;
	}
	return null;
}

/** ExplorerFactory handler: serves the live Harness project parts snapshot. */
export function serveExploreParts(): Response {
	return json(projectCatalog(), { headers });
}

/** Serve listed images through the same owner check as the catalog. */
export async function serveExploreScreenshot(event: HubApiFactoryEvent): Promise<Response> {
	if (!(await explorerAllowed(event))) return new Response(null, { status: 404, headers });
	const file = event.params?.file ?? '';
	if (!SAFE_PNG_RE.test(file)) return new Response(null, { status: 400, headers });
	const png = { ...headers, 'content-type': 'image/png' };
	if (typeof __HUB_CATALOG__ !== 'undefined') {
		const encoded = __HUB_CATALOG__.images[file];
		return encoded
			? new Response(
					Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0)),
					{ headers: png }
				)
			: new Response(null, { status: 404, headers });
	}
	const dir = findSnapDir(process.cwd());
	if (!dir || !existsSync(join(dir, file))) return new Response(null, { status: 404, headers });
	return new Response(readFileSync(join(dir, file)), { headers: png });
}

type CatalogSession = { actor: { id: string }; kind: string; resource?: string };
export const catalogRoutes = [
	'/api/explore',
	'/api/explore/screenshot/[file]',
	'/api/explore/history/[part]',
	'/api/explore/commit/[sha]',
	'/api/explore/built/[project]',
	'/api/projects/[project]/catalog',
	'/api/projects/[project]/catalog/[file]'
];

function nativeOwner(owner: string, session?: CatalogSession | null) {
	return nativeList(session, owner).allowed;
}
function catalogRead(event: HubApiFactoryEvent, file?: string) {
	const path = '/api/projects/harness/catalog' + (file ? '/' + file : '');
	const url = new URL(event.request.url);
	return (
		event.request.method === 'GET' &&
		event.params?.project === 'harness' &&
		url.pathname === path &&
		!url.search &&
		!url.hash
	);
}
export async function nativeCatalogResponse(
	event: HubApiFactoryEvent,
	owner: string,
	session?: CatalogSession | null
) {
	const file = event.params?.file;
	const denied = () => new Response(null, { status: 404, headers });
	if (!nativeOwner(owner, session) || !catalogRead(event, file)) return denied();
	if (file === undefined) return serveExploreParts();
	if (!/^[a-z0-9-]{1,100}\.png$/.test(file)) return denied();
	const snapshot = projectCatalog();
	const listed = [...snapshot.pages, ...snapshot.components].some((row) =>
		row.captures?.some((c) => c.path === '/api/explore/screenshot/' + file)
	);
	if (!listed || typeof __HUB_CATALOG__ === 'undefined') return denied();
	const png = __HUB_CATALOG__.images[file];
	return png ? json({ file, png }, { headers }) : denied();
}

/** Use the same ExplorerFactory source. Native callers must have the owner's projects grant. */
export async function serveExplorePartsNative(event: HubApiFactoryEvent) {
	const config = hubEnvConfig({ ...env, ...event.platform?.env });
	const owner = config.HARNESS_TRACKER_OVERVIEW_OWNER_ACTOR_ID?.trim() ?? '';
	const session = owner ? await overviewSessions(config)?.resolve(event.request) : null;
	return nativeCatalogResponse(event, owner, session);
}

export {
	serveExplorePartsBuilt,
	serveExplorePartsCommit,
	serveExplorePartsHistory
} from './PartsServerFactory.exploreData';
