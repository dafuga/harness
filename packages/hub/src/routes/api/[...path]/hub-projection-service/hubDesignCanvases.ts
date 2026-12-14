// @harness-uid u_6ge2cfqn3l
import {
	canvasFile,
	canvasManifest,
	designsRoot,
	isCanvasName,
	maxArtboardBytes
} from '$reports/utils/planning-collaboration/canvasManifest';
import { canvasBoards } from '$reports/utils/planning-collaboration/canvasBoards';
import type {
	CanvasManifest,
	DesignCanvasData,
	DesignCanvasPage
} from '$reports/utils/planning-collaboration/designCanvas.types';
import { hubSource, hubRead } from '../../../../utils/development-tooling/hubSource';
import type { SourceEntry } from 'collaboration';
import { hubRaw } from '../../../../utils/development-tooling/hubRaw';
import type { HubSourceContext } from '../../../../utils/development-tooling/hubSource';
import { hubFail } from '../../../../utils/development-tooling/hubJson';
import type { DesignCanvasQuery, Input } from './hubDesignCanvases.types';

const manifestPath = new RegExp(`^${designsRoot}/([a-z0-9][a-z0-9-]{0,63})/${canvasFile}$`);
const maxCanvases = 100;
const oversized = ' '.repeat(maxArtboardBytes + 1);
const decode = (bytes: Uint8Array) => new TextDecoder().decode(bytes);

/**
 * The canvases committed at a branch's tip, or at one commit, with the artboards of the asked
 * canvas (else the first with a readable manifest). Membership was checked by the caller's project read.
 */
export async function hubDesignCanvases(
	input: Input,
	query: DesignCanvasQuery
): Promise<DesignCanvasPage> {
	const { context, branch, branches } = await revision(input, query);
	const found = await manifests(context);
	const asked = query.canvas ?? [...found].find(([, manifest]) => manifest !== null)?.[0];
	if (query.canvas && !found.has(query.canvas)) return hubFail('not-found');
	return {
		commit: context.commit,
		branch,
		branches,
		canvases: [...found].map(summary),
		canvas: asked ? await canvas(context, asked, found.get(asked) ?? null) : null
	};
}

/** The asked branch, else the default one; a pinned commit needs no branch that still exists. */
async function revision(input: Input, query: DesignCanvasQuery) {
	const all = await input.source.branches(input.project.sourceRepository);
	const named = (name: string) => all.find((b) => b.name === name);
	const branch = query.branch ? named(query.branch) : (named('main') ?? all[0]);
	const ref = query.commit ?? (branch && `refs/heads/${branch.name}`);
	if (!ref) return hubFail('not-found');
	return {
		context: await hubSource({ ...input, ref }),
		branch: branch?.name ?? query.branch ?? '',
		branches: all.map((b) => b.name)
	};
}

function summary([name, manifest]: [string, CanvasManifest | null]) {
	return {
		name,
		title: manifest?.title ?? `${name} (unreadable ${canvasFile})`,
		artboards: manifest?.artboards.length ?? 0
	};
}

/** A broken manifest stays listed as null, so one bad canvas never hides the others. */
async function manifests(context: HubSourceContext) {
	const paths = context.entries
		.map((entry) => manifestPath.exec(entry.path))
		.filter((match) => match !== null)
		.sort((a, b) => a[1].localeCompare(b[1]))
		.slice(0, maxCanvases);
	const read = paths.map(
		async ([path, name]) => [name, await readManifest(context, path)] as const
	);
	return new Map<string, CanvasManifest | null>(await Promise.all(read));
}

async function readManifest(
	context: HubSourceContext,
	path: string
): Promise<CanvasManifest | null> {
	let text: string;
	try {
		text = decode(await hubRead(context, path));
	} catch (error) {
		if (
			error instanceof Error &&
			'code' in error &&
			(error.code === 'artifact-corrupt' ||
				error.code === 'blob-integrity' ||
				error.code === 'not-found')
		)
			return null;
		throw error;
	}
	try {
		return canvasManifest(text);
	} catch {
		return null;
	}
}

/** Ask previews read one pinned, self-contained canvas from the authorized project. */
export async function hubAttachedCanvas(input: Input, name: string, commit: string) {
	if (!isCanvasName(name) || !/^[a-f0-9]{40}$/.test(commit)) return hubFail('invalid-input');
	const context = await hubSource({ ...input, ref: commit });
	if (context.commit !== commit) return hubFail('ref-mismatch');
	const path = `${designsRoot}/${name}/${canvasFile}`;
	const entry = canvasBlob(context, path);
	if (!entry) return hubFail('not-found');
	if ((entry.size ?? Infinity) > maxArtboardBytes) return hubFail('metadata-too-large');
	const manifest = canvasManifest(decode(await hubRaw(context, entry)));
	return canvas(context, name, manifest, true);
}

function canvasBlob(context: HubSourceContext, path: string) {
	return context.entries.find(
		(entry) =>
			entry.path === path && entry.type === 'blob' && ['100644', '100755'].includes(entry.mode)
	);
}

async function canvas(
	context: HubSourceContext,
	name: string,
	manifest: CanvasManifest | null,
	attached = false
): Promise<DesignCanvasData> {
	if (!manifest) return hubFail();
	const entries = manifest.artboards.flatMap(({ file }) => {
		const entry = canvasBlob(context, `${designsRoot}/${name}/${file}`);
		return entry ? [{ file, entry }] : [];
	});
	// The ask viewer loads the full set once. Cap it before fetching any of the HTML.
	const bytes = entries.reduce(
		(sum, { entry }) => sum + Math.min(entry.size ?? Infinity, maxArtboardBytes),
		0
	);
	if (attached && bytes > 4 * 1024 * 1024) return hubFail('metadata-too-large');
	const sources = new Map<string, string>();
	for (let start = 0; start < entries.length; start += 6) {
		await Promise.all(
			entries.slice(start, start + 6).map(async ({ file, entry }) => {
				sources.set(file, await readArtboard(context, entry, attached));
			})
		);
	}
	return { name, title: manifest.title, boards: canvasBoards(manifest, sources) };
}

async function readArtboard(context: HubSourceContext, entry: SourceEntry, attached: boolean) {
	if ((entry.size ?? (attached ? Infinity : 0)) > maxArtboardBytes) return oversized;
	const content = attached ? await hubRaw(context, entry) : await hubRead(context, entry.path);
	return content.byteLength > maxArtboardBytes ? oversized : decode(content);
}
