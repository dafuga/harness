// @harness-uid u_kw7hf3onif
import type { ApprovedPins } from './pageDesignManifest.types';
import { access, readFile, mkdir, writeFile, rename, rm, mkdtemp } from 'node:fs/promises';
import { join, dirname, basename } from 'node:path';
import { z } from 'zod';
import { CommitTreeAdapter } from '../../../adapters/git-source-history/CommitTreeAdapter';
import { ExpectedCliError } from '../../../core/errors';
import { canvasManifest } from '../../../../packages/reports/src/utils/planning-collaboration/canvasManifest';
import type { BuildKind } from './buildStages.types';
import { approvalLineage, lineageFields } from './designChangeRecord';

const oid = z.string().regex(/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/);
const board = z.object({
	name: z.string().min(1),
	path: z.string().regex(/^designs\/[\w-]+\/[\w-]+\.html$/),
	blob: oid
});
const manifest = z.object({
	version: z.literal(1),
	page: z.string(),
	decision: z.literal('approved'),
	approvalItem: z.string().min(1),
	revision: oid,
	artboards: z.array(board).min(1),
	library: z.array(board),
	...lineageFields
});
function location(name: string, kind: BuildKind) {
	if (!/^[\p{L}\p{N}][\p{L}\p{N} _-]{0,119}$/u.test(name))
		throw new ExpectedCliError('Invalid design page name.');
	return (
		'designs/' +
		(kind === 'page' ? 'pages' : kind + '-designs') +
		'/' +
		encodeURIComponent(name) +
		'.json'
	);
}
/** A screen's name without its platform word, so each platform's drawing of one screen shares a stem. */
const stem = (path: string) =>
	basename(path, '.html').replace(/(?:Desktop|Web|Phone|Mobile|Tablet|Mac)(?=[A-Z]|$)/, '');
export async function savePageDesign(
	root: string,
	name: string,
	design: ApprovedPins,
	kind: BuildKind = 'page'
) {
	const tree = await CommitTreeAdapter.open(root, design.reviewedRevision);
	const entries = await tree.list();
	const prefix = 'designs/' + design.canvas + '/';
	const pinned = design.artboards[0].path;
	const componentSheets = [];
	const artboards = [];
	for (const item of entries.filter(
		(e) =>
			e.path === prefix + 'canvas.json' ||
			/^designs\/(?:components|component-library)\/canvas\.json$/.test(e.path)
	)) {
		for (const a of canvasManifest(await tree.read(item.path)).artboards) {
			const path = dirname(item.path) + '/' + a.file;
			const blob = entries.find((e) => e.path === path)?.hash;
			if (!blob) throw new ExpectedCliError('Missing approved design picture ' + a.title);
			const picture = { path, blob, name: a.title };
			if (dirname(pinned) === dirname(path) && stem(path) === stem(pinned)) artboards.push(picture);
			if (/States\.html$/.test(a.file) || !item.path.startsWith(prefix))
				componentSheets.push({ ...picture, name: a.title.split(':')[0] });
		}
	}
	artboards.sort((a, b) => Number(b.path === pinned) - Number(a.path === pinned));
	const path = location(name, kind);
	const reviewed = { tree, canvas: design.canvas, page: name };
	const record = manifest.parse({
		...(await approvalLineage(join(root, path), reviewed)),
		version: 1,
		page: name,
		decision: design.decision,
		approvalItem: design.item,
		revision: tree.revision,
		artboards,
		library: componentSheets
	});
	const dir = dirname(join(root, path));
	await mkdir(dir, { recursive: true });
	const temp = await mkdtemp(join(dir, '.design-'));
	try {
		await writeFile(join(temp, 'manifest'), JSON.stringify(record, null, 2) + '\n');
		await rename(join(temp, 'manifest'), join(root, path));
	} finally {
		await rm(temp, { recursive: true, force: true });
	}
	return { manifest: path, ...record };
}
/** Whether a design of this target is saved, read or not. */
export async function hasPageDesign(
	root: string,
	name: string,
	kind: BuildKind = 'page'
): Promise<boolean> {
	return access(join(root, location(name, kind))).then(
		() => true,
		() => false
	);
}
export async function readPageDesign(root: string, name: string, kind: BuildKind = 'page') {
	const path = location(name, kind);
	const message =
		'No approved design is available for ' +
		name +
		'. Run harness design ' +
		kind +
		' ' +
		name +
		' first.';
	try {
		const saved = manifest.parse(JSON.parse(await readFile(join(root, path), 'utf8')));
		if (saved.page !== name) throw new ExpectedCliError('Page name mismatch');
		const tree = await CommitTreeAdapter.open(root, saved.revision);
		const files = new Map((await tree.list()).map((e) => [e.path, e.hash]));
		for (const p of [...saved.artboards, ...saved.library])
			if (files.get(p.path) !== p.blob) throw new ExpectedCliError('Design blob mismatch');
		return { ...saved, tree, manifest: path };
	} catch (cause) {
		throw new ExpectedCliError(message + ' ' + (cause instanceof Error ? cause.message : ''));
	}
}
