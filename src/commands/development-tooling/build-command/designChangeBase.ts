// @harness-uid u_kw7hf3onif
import { access } from 'node:fs/promises';
import { basename, dirname, join } from 'node:path';
import type { Browser } from '@playwright/test';
import { ExpectedCliError } from '../../../core/errors';
import { artboardSize } from '../../../../packages/reports/src/utils/planning-collaboration/artboardSize';
import type { BuildKind } from './buildStages.types';
import type { ApprovedBase, ApprovedBoard } from './designChange.types';
import { artboardParts } from './designChangeParts';
import { pictureFills } from './designReferenceFills';
import { shrunkPictures, withArtboardPage } from './designReferenceRender';
import { stylePictures } from './designStyleInputs';
import { readPageDesign } from './pageDesignManifest';

/** A change shows the model this many library sheets at most, beside the approved artboard. */
const shownSheets = 2;

/**
 * The approved design a change starts from: every artboard at the revision its approval pinned,
 * rendered light and measured once, and its library sheets as pictures for the model. A page
 * without an approved design needs a baseline first.
 */
export async function approvedBase(
	browser: Browser,
	target: { root: string; name: string; kind: BuildKind; run: string }
): Promise<ApprovedBase> {
	const saved = await readPageDesign(target.root, target.name, target.kind);
	const boards: ApprovedBoard[] = [];
	for (const { path, name: title } of saved.artboards) {
		const html = await saved.tree.read(path);
		const size = artboardSize(html);
		if (!size) throw new ExpectedCliError('The approved artboard ' + path + ' declares no size.');
		const [{ bytes, sha256 }] = await stylePictures(browser, [{ path, html, size }]);
		const { parts } = await withArtboardPage(browser, { html, size }, artboardParts);
		const fills = await pictureFills(browser, bytes, size);
		const [name, canvas] = [basename(path, '.html'), basename(dirname(path))];
		boards.push({ name, canvas, path, title, html, size, bytes, sha256, parts, fills });
	}
	const library = await Promise.all(
		saved.library.slice(0, shownSheets).map(async ({ path }) => {
			const html = await saved.tree.read(path);
			return { path, html, size: artboardSize(html) ?? boards[0].size };
		})
	);
	const sheets = await shrunkPictures(browser, await stylePictures(browser, library), {
		run: target.run,
		prefix: 'library'
	});
	const base = { revision: saved.revision, approvalItem: saved.approvalItem };
	return { base, boards, sheets };
}

/** Refuse a page with no saved approval before anything is rendered or asked. */
export async function requireApproved(root: string, name: string, kind: BuildKind): Promise<void> {
	const folder = kind === 'page' ? 'pages' : kind + '-designs';
	const saved = join(root, 'designs', folder, encodeURIComponent(name) + '.json');
	const found = await access(saved).then(
		() => true,
		() => false
	);
	if (!found)
		throw new ExpectedCliError('No approved design for ' + name + '. Approve a baseline first.');
}
