import { existsSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { json } from '@sveltejs/kit';
import { readLiveProjectParts } from '../explorer/readLiveProjectParts';
import type { HubApiFactoryEvent } from './hubApiFactoryDispatch.types';

const SAFE_PNG_RE = /^[a-z0-9-]+\.png$/;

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
	const snapshot = readLiveProjectParts();
	return json(snapshot, {
		headers: { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' }
	});
}

/** ExplorerFactory handler: serves verified dark-mode PNG screenshots from design-snapshots. */
export function serveExploreScreenshot(event: HubApiFactoryEvent): Response {
	const file = event.params?.file ?? '';
	if (!SAFE_PNG_RE.test(file)) {
		return new Response('Invalid screenshot filename.', { status: 400 });
	}
	const snapDir = findSnapDir(process.cwd());
	if (!snapDir) return new Response('Snapshot directory not found.', { status: 404 });
	const full = join(snapDir, file);
	if (!existsSync(full)) return new Response('Screenshot not found.', { status: 404 });
	return new Response(readFileSync(full), {
		status: 200,
		headers: {
			'content-type': 'image/png',
			'cache-control': 'public, max-age=300'
		}
	});
}
