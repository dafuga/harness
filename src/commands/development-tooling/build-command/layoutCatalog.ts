// @harness-uid u_kw7hf3onif
import { readdir, readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { CommitTreeAdapter } from '../../../adapters/git-source-history/CommitTreeAdapter';
import { layoutRoleMeta } from './layoutParts';
import type {
	DetectedLayout,
	ExistingLayout,
	LayoutRole,
	PlannedLayout
} from './layoutParts.types';

const roles = Object.keys(layoutRoleMeta) as LayoutRole[];
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '');

function roleForName(name: string): LayoutRole | undefined {
	const key = norm(name);
	return roles.find(
		(role) => norm(layoutRoleMeta[role].id) === key || norm(layoutRoleMeta[role].name) === key
	);
}

/** Finds committed layout components already implemented in the codebase (e.g. Sidebar.svelte). */
async function codebaseLayouts(root: string): Promise<ExistingLayout[]> {
	const found: ExistingLayout[] = [];
	const tree = await CommitTreeAdapter.open(root, 'HEAD').catch(() => undefined);
	if (!tree) return found;
	const entries = await tree.list();
	for (const { path } of entries) {
		const match = /(?:^|\/)src\/components\/[^/]+\/([A-Za-z0-9]+)\.svelte$/.exec(path);
		if (!match) continue;
		const role = roleForName(match[1]);
		if (!role || found.some((item) => item.layoutRole === role)) continue;
		found.push({ id: layoutRoleMeta[role].id, layoutRole: role, match: path, source: path });
	}
	return found;
}

interface SavedRunLayout {
	id?: string;
	layoutRole?: LayoutRole;
	source?: string | null;
}

/** Reads the newest run.json for one previously planned page, if it contains layout entries. */
async function newestPageLayouts(root: string, pageDir: string) {
	const base = join(root, 'output/build-plans', pageDir);
	const runs = (await readdir(base).catch(() => [] as string[])).filter((d) =>
		d.startsWith('run-')
	);
	const dated = await Promise.all(
		runs.map(async (run) => {
			const file = join(base, run, 'run.json');
			const info = await stat(file).catch(() => undefined);
			return info ? { file, mtime: info.mtimeMs } : undefined;
		})
	);
	const ordered = dated
		.filter((d): d is NonNullable<typeof d> => Boolean(d))
		.sort((a, b) => b.mtime - a.mtime);
	for (const item of ordered) {
		const raw = await readFile(item.file, 'utf8').catch(() => undefined);
		if (!raw) continue;
		const parsed = JSON.parse(raw) as { result?: { name?: string; layout?: SavedRunLayout[] } };
		const layouts = parsed.result?.layout;
		if (Array.isArray(layouts) && layouts.length)
			return { page: parsed.result?.name ?? pageDir, mtime: item.mtime, layouts };
	}
	return undefined;
}

/** Finds layout components already planned by earlier pages under output/build-plans/. */
async function plannedPageLayouts(root: string, excludePage: string): Promise<ExistingLayout[]> {
	const dir = join(root, 'output/build-plans');
	const pages = (await readdir(dir).catch(() => [] as string[])).filter(
		(entry) => entry !== encodeURIComponent(excludePage) && entry !== excludePage
	);
	const entries = (await Promise.all(pages.map((p) => newestPageLayouts(root, p))))
		.filter((item): item is NonNullable<typeof item> => Boolean(item))
		.sort((a, b) => a.mtime - b.mtime);
	const found: ExistingLayout[] = [];
	for (const entry of entries) {
		for (const item of entry.layouts) {
			const role = item.layoutRole;
			if (!role || !layoutRoleMeta[role] || found.some((f) => f.layoutRole === role)) continue;
			const id = item.id ?? layoutRoleMeta[role].id;
			found.push({
				id,
				layoutRole: role,
				match: `${entry.page}/${id}`,
				source: item.source ?? null
			});
		}
	}
	return found;
}

/**
 * Discovers reusable layout components across the codebase, earlier page plans, and design library.
 * Earlier sources take priority so every page maps to the same canonical layout component ID.
 */
export async function discoverExistingLayouts(
	root: string,
	excludePage: string,
	libraryNames: string[] = []
): Promise<ExistingLayout[]> {
	const found: ExistingLayout[] = [];
	const add = (items: ExistingLayout[]) => {
		for (const item of items) {
			if (!found.some((existing) => existing.layoutRole === item.layoutRole)) found.push(item);
		}
	};
	add(await codebaseLayouts(root));
	add(await plannedPageLayouts(root, excludePage));
	for (const sheet of libraryNames) {
		const role = roleForName(sheet);
		if (role) add([{ id: layoutRoleMeta[role].id, layoutRole: role, match: sheet, source: null }]);
	}
	return found;
}

/** Maps each detected artboard layout landmark to an existing layout ID or marks it new. */
export function matchLayoutParts(
	detected: DetectedLayout[],
	existing: ExistingLayout[],
	pageName: string
): PlannedLayout[] {
	return detected.map((item, i) => {
		const reused = existing.find((e) => e.layoutRole === item.layoutRole);
		return {
			...item,
			id: reused?.id ?? item.id,
			kind: 'layout',
			usedBy: [pageName],
			decision: reused ? 'reuse' : 'new',
			designMatch: reused ? reused.match : null,
			source: reused?.source ?? null,
			image: 'layout-' + i + '.png'
		};
	});
}

export function formatLayouts(layouts: PlannedLayout[]) {
	return layouts.map((l) => ({
		id: l.id,
		layoutRole: l.layoutRole,
		kind: l.kind,
		name: l.name,
		description: l.description,
		usedBy: l.usedBy,
		decision: l.decision,
		designMatch: l.designMatch,
		source: l.source,
		elementId: l.elementId,
		rect: l.rect,
		viewport: l.viewport,
		artboard: l.artboard,
		artboardIndex: l.artboardIndex,
		slot: l.slot,
		backdrop: l.backdrop,
		image: l.image
	}));
}
