// @harness-uid u_kw7hf3onif
import { createHash } from 'node:crypto';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, posix } from 'node:path';
import type { GitAdapter } from '../../../adapters/git-source-history/GitAdapter';
import {
	mergeRegistry,
	normalizeName,
	parseRegistryFile,
	registryEntry
} from './componentRegistry';
import type {
	CropPicture,
	CropPlanPart,
	RegistryConfig,
	RegistryRow
} from './componentRegistry.types';
import { sharedName } from './componentRegistryPlan';
import { sharedTip } from './componentRegistryTip';

const parsed = (text: string): unknown => {
	try {
		return JSON.parse(text);
	} catch {
		return undefined;
	}
};

/**
 * The rows the list's refs hold on the remote, or the one ref `only` names. A ref's commit keeps
 * its entry as its message; a ref that moved while it was read is left for the next view.
 */
export async function refRows(
	git: GitAdapter,
	config: RegistryConfig,
	only?: string
): Promise<RegistryRow[]> {
	const pattern = only ?? `${config.refs}/*`;
	const listed = (await git.run(['ls-remote', config.remote, pattern])).split('\n');
	const refs = listed.filter(Boolean).map((line) => line.split(/\s+/));
	if (!refs.length) return [];
	const names = refs.map((ref) => ref[1]);
	await git.attempt(['fetch', '--quiet', '--no-tags', config.remote, ...names]);
	const rows: RegistryRow[] = [];
	for (const [oid] of refs) {
		const text = await git.attempt(['show', '-s', '--format=%B', oid]);
		const entry = text === undefined ? undefined : registryEntry.safeParse(parsed(text));
		if (entry?.success) rows.push({ ...entry.data, from: 'ref', oid });
	}
	return rows;
}

/** The components of `targets` a shared branch holds as files, each pinned to the branch's tip. */
async function treeRows(
	git: GitAdapter,
	at: { branch: string; tip: string; time: string },
	targets: string[]
): Promise<RegistryRow[]> {
	if (!targets.length) return [];
	const found = await git.attempt(['ls-tree', '-r', '--name-only', at.tip, '--', ...targets]);
	const files = (found ?? '').split('\n').filter(Boolean);
	return files.map((target) => ({
		...{ component: posix.basename(target).replace(/\.[^.]+$/, ''), target, files: [target] },
		...{ owner: at.branch, status: 'EXISTING' as const, branch: at.branch, commit: at.tip },
		...{ at: at.time, from: 'tree' as const }
	}));
}

/**
 * One view of the list, read through the remote without touching the checkout's branch: the
 * shared branch's file, the refs of planned components, and those of `targets` that a shared
 * branch (or one named under `also`, such as main) already holds as files.
 */
export async function viewRegistry(
	git: GitAdapter,
	config: RegistryConfig,
	targets: string[],
	time: string
): Promise<RegistryRow[]> {
	const tip = await sharedTip(git, config);
	const text = tip ? await git.attempt(['show', `${tip}:${config.file}`]) : undefined;
	const trees = tip ? await treeRows(git, { branch: config.branch, tip, time }, targets) : [];
	for (const branch of config.also ?? []) {
		const other = await sharedTip(git, config, branch);
		if (other) trees.push(...(await treeRows(git, { branch, tip: other, time }, targets)));
	}
	return mergeRegistry(parseRegistryFile(text), await refRows(git, config), trees);
}

/** Sha256 of a plan part's crop image from its `crop` field, `pictures` list, or file on disk. */
export function partCropSha(
	root: string,
	folder: string,
	part: CropPlanPart,
	pictures?: CropPicture[]
): string | undefined {
	if (part.crop) return part.crop;
	if (!part.image) return undefined;
	const hit =
		pictures?.find((pic) => pic.file === part.image) ??
		pictures?.find((pic) => !pic.file && pic.name === part.name);
	if (hit?.sha256) return hit.sha256;
	const full = join(root, folder, part.image);
	return existsSync(full)
		? createHash('sha256').update(readFileSync(full)).digest('hex')
		: undefined;
}

function latestOwnerFolder(root: string, owner: string): string | undefined {
	const base = join(root, 'output/build-plans', encodeURIComponent(owner));
	if (!existsSync(base)) return undefined;
	const runs = readdirSync(base)
		.filter((name) => name.startsWith('run-') && existsSync(join(base, name, 'run.json')))
		.map((name) => ({ name, mtime: statSync(join(base, name, 'run.json')).mtimeMs }))
		.sort((a, b) => b.mtime - a.mtime || b.name.localeCompare(a.name));
	return runs[0] ? join('output/build-plans', encodeURIComponent(owner), runs[0].name) : undefined;
}

function addPartCrop(
	out: Map<string, string>,
	ctx: { root: string; folder: string; pictures?: CropPicture[] },
	part: CropPlanPart
) {
	const sha = partCropSha(ctx.root, ctx.folder, part, ctx.pictures);
	if (!sha) return;
	for (const name of [part.id ?? part.variant ?? sharedName(part), part.source, part.designMatch]) {
		const norm = name ? normalizeName(name) : '';
		if (norm) out.set(norm, sha);
	}
}

function ownerPlanCrops(root: string, owner: string): Map<string, string> {
	const folder = latestOwnerFolder(root, owner);
	if (!folder) return new Map();
	const saved = parsed(readFileSync(join(root, folder, 'run.json'), 'utf8')) as
		| { result?: { shared?: CropPlanPart[]; layout?: CropPlanPart[]; pictures?: CropPicture[] } }
		| undefined;
	const result = saved?.result;
	if (!result) return new Map();
	const out = new Map<string, string>();
	const ctx = { root, folder, pictures: result.pictures };
	for (const part of [...(result.layout ?? []), ...(result.shared ?? [])])
		addPartCrop(out, ctx, part);
	return out;
}

/** Populate `row.crop` in memory from committed owner plans for entries registered before crop hashes. */
export function hydrateOwnerCrops(root: string, rows: RegistryRow[]): void {
	const cache = new Map<string, Map<string, string>>();
	for (const row of rows) {
		if (row.crop) continue;
		if (!cache.has(row.owner)) cache.set(row.owner, ownerPlanCrops(root, row.owner));
		const byName = cache.get(row.owner)!;
		const found = [row.component, ...(row.aliases ?? [])]
			.map((name) => byName.get(normalizeName(name)))
			.find(Boolean);
		if (found) row.crop = found;
	}
}
