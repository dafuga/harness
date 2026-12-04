// @harness-uid u_kw7hf3onif
import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { basename, join, resolve } from 'node:path';
import type { Browser } from '@playwright/test';
import { ExpectedCliError } from '../../../core/errors';
import { artboardSize } from '../../../../packages/reports/src/utils/planning-collaboration/artboardSize';
import { readReferences } from './designReferenceArtboards';
import type { ReferencePicture } from './designReferenceArtboards.types';
import { withArtboardPage } from './designReferenceRender';
import type { BuildOptions } from './buildStages.types';
import type { ContentFile, StyleArtboard, StyleSources } from './designStyleInputs.types';
import { readPageDesign } from './pageDesignManifest';

const maxContentFiles = 8,
	maxSourceBytes = 48 * 1024;

const given = (list?: string[]) => (list?.length ?? 0) > 0;

/** Whether the look and the content of a drawing are given apart. */
export const isStyled = (options: BuildOptions): boolean =>
	given(options.style) || given(options.content);

/** Refuse inputs that mix redrawing a picture with styling after one. */
export function checkSources(options: BuildOptions): void {
	const styled = isStyled(options);
	if (options.from || (options.goal && !styled))
		throw new ExpectedCliError('--reference takes only the target name and its pictures.');
	if (styled && given(options.reference))
		throw new ExpectedCliError(
			'--reference redraws its pictures; with --content give the look as --style.'
		);
	if (options.over && !styled)
		throw new ExpectedCliError(
			'--over names the saved page a dialog sits over; give it with --content.'
		);
	if (styled && !given(options.content))
		throw new ExpectedCliError(
			'--style needs --content: an old screenshot or source listing what the screen holds.'
		);
}

/** Read the look and the content of a styled drawing, refusing either before a model call. */
export async function styleSources(root: string, options: BuildOptions): Promise<StyleSources> {
	const content = await readContent(root, options.content ?? []);
	const given = options.style ?? [];
	const pages = await savedPages(root);
	const names = given.length ? given : pages;
	if (!names.length)
		throw new ExpectedCliError(
			'No approved design is saved in designs/pages. Give --style pictures or saved page names.'
		);
	const style: StyleSources['style'] = [];
	for (const name of names)
		style.push(
			...(/\.png$/i.test(name)
				? await readReferences(root, [name], 'Style picture')
				: await savedArtboards(root, name))
		);
	const over = options.over
		? { page: options.over, boards: await savedArtboards(root, options.over) }
		: undefined;
	return { style, content, goal: options.goal, pages, over };
}

/** Old screenshots (PNG) and source files (text) that list what the screen holds. */
async function readContent(root: string, paths: string[]): Promise<ContentFile[]> {
	if (paths.length > maxContentFiles)
		throw new ExpectedCliError('Give at most ' + maxContentFiles + ' content files.');
	const files = await Promise.all(paths.map((path) => contentFile(root, path)));
	const source = files.reduce((sum, file) => sum + Buffer.byteLength(file.text ?? ''), 0);
	if (source > maxSourceBytes)
		throw new ExpectedCliError(
			'Content source is larger than 48 KB: give only the files of this screen.'
		);
	return files;
}

async function contentFile(root: string, path: string): Promise<ContentFile> {
	if (/\.png$/i.test(path)) {
		const [picture] = await readReferences(root, [path], 'Content picture');
		return { path, sha256: picture.sha256, picture };
	}
	const bytes = await readFile(resolve(root, path)).catch(() => {
		throw new ExpectedCliError('Content file ' + path + ' could not be read.');
	});
	if (bytes.includes(0))
		throw new ExpectedCliError('Content file ' + path + ' is neither a PNG nor text.');
	const sha256 = createHash('sha256').update(bytes).digest('hex');
	return { path, sha256, text: bytes.toString('utf8') };
}

/** Every page with an approved design saved in designs/pages, by name. */
async function savedPages(root: string) {
	const files = await readdir(join(root, 'designs/pages')).catch(() => [] as string[]);
	return files
		.filter((file) => file.endsWith('.json'))
		.map((file) => decodeURIComponent(basename(file, '.json')))
		.sort();
}

/** The artboards of a saved approved design, read at the revision its approval pinned. */
async function savedArtboards(root: string, name: string): Promise<StyleArtboard[]> {
	const { tree, artboards } = await readPageDesign(root, name);
	const boards: StyleArtboard[] = [];
	for (const { path } of artboards) {
		const html = await tree.read(path);
		const size = artboardSize(html);
		if (size) boards.push({ path, html, size });
	}
	return boards;
}

/**
 * The saved design a dialog sits over: the page named with --over, else the saved page the reader
 * of the old screen named. A name that is not a saved page is no saved design.
 */
export async function savedBehind(
	root: string,
	reported: { saved?: string | null } | null | undefined,
	sources: StyleSources
): Promise<StyleSources['over']> {
	const page = reported?.saved;
	if (sources.over || !page || !sources.pages.includes(page)) return sources.over;
	return { page, boards: await savedArtboards(root, page) };
}

/** Each style source as a picture: a given PNG as it is, a saved artboard rendered light. */
export function stylePictures(
	browser: Browser,
	style: StyleSources['style']
): Promise<ReferencePicture[]> {
	return Promise.all(
		style.map(async (source): Promise<ReferencePicture> => {
			if ('bytes' in source) return source;
			const bytes = await withArtboardPage(browser, source, (page) => page.screenshot());
			const sha256 = createHash('sha256').update(bytes).digest('hex');
			return { path: source.path, bytes, sha256, ...source.size };
		})
	);
}
