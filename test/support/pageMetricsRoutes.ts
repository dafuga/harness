import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import type { RouteFolder } from './pageMetrics.types';

/** Pages an app shell shows without a route of their own. Anything else is not a known page. */
const shellPages = new Set([
	'home',
	'tasks',
	'projects',
	'agents',
	'computers',
	'reminders',
	'scheduled',
	'plans',
	'vault',
	'settings'
]);

export function isShellPage(page: string): boolean {
	return shellPages.has(page);
}

/**
 * The literal and dynamic folders of a project's routes. Layout groups add no path segment. A
 * project without routes has an empty tree, so every segment of its paths stays hidden.
 */
export function routeTree(
	directory = join(process.cwd(), 'src', 'routes'),
	into: RouteFolder = { fixed: new Map() }
): RouteFolder {
	let entries;
	try {
		entries = readdirSync(directory, { withFileTypes: true });
	} catch {
		return into;
	}
	for (const entry of entries) {
		if (!entry.isDirectory()) continue;
		const path = join(directory, entry.name);
		if (entry.name.startsWith('(')) routeTree(path, into);
		else if (entry.name.startsWith('[')) into.dynamic = routeTree(path, into.dynamic);
		else into.fixed.set(entry.name, routeTree(path, into.fixed.get(entry.name)));
	}
	return into;
}

/**
 * Keep only segments that are literal route folders at that position. A dynamic position, and
 * everything the routes do not define, could be an ID, name or address and becomes `:id`.
 */
export function routeName(path: string, routes: RouteFolder): string {
	let folder: RouteFolder | undefined = routes;
	const words = path
		.split('/')
		.filter(Boolean)
		.slice(0, 5)
		.map((part) => {
			const fixed: RouteFolder | undefined = folder?.fixed.get(part);
			folder = fixed ?? folder?.dynamic;
			return fixed ? part : ':id';
		});
	return words.join('/') || 'home';
}
