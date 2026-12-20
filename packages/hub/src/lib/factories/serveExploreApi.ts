import { env } from '$env/dynamic/private';
import { hubEnvConfig } from '../../configs/development-tooling/hubEnvConfig';
import { overviewSessions } from '../../routes/api/tracker-overview/trackerOverviewPolicy';
import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { json } from '@sveltejs/kit';
import { readLiveProjectParts } from '../explorer/readLiveProjectParts';
import type { HubApiFactoryEvent } from './hubApiFactoryDispatch.types';

const SAFE_PNG_RE = /^[a-z0-9-]+\.png$/;

declare const __HUB_CATALOG__: {
	snapshot: ReturnType<typeof readLiveProjectParts>;
	images: Record<string, string>;
};

const headers = { 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' };

export async function explorerAllowed({ request, platform }: HubApiFactoryEvent) {
	const config = hubEnvConfig({ ...env, ...platform?.env });
	if (import.meta.env.DEV && !platform && !config.HARNESS_ENVIRONMENT) return true;
	const owner = config.HARNESS_TRACKER_OVERVIEW_OWNER_ACTOR_ID;
	if (!owner) return false;
	const session = await overviewSessions(config)?.resolve(request);
	return session?.actor.id === owner;
}

export function projectCatalog() {
	return typeof __HUB_CATALOG__ === 'undefined' ? readLiveProjectParts() : __HUB_CATALOG__.snapshot;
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
