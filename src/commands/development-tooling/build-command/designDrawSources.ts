// @harness-uid u_kw7hf3onif
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Browser } from '@playwright/test';
import { z } from 'zod';
import { ExpectedCliError } from '../../../core/errors';
import { uiDesignGuide } from '../../../guides/development-tooling/uiDesign';
import { artboardSize } from '../../../../packages/reports/src/utils/planning-collaboration/artboardSize';
import { readReferences } from './designReferenceArtboards';
import { designProductRules } from './designProductRules';
import { withArtboardPage } from './designReferenceRender';
import { readPageDesign } from './pageDesignManifest';
import type { DrawSources, SourceAsk } from './designDrawSources.types';

/** The saved approved design of a page; undefined when none was ever saved. */
export async function savedPageDesign(root: string, name: string) {
	try {
		return await readPageDesign(root, name);
	} catch (error) {
		if (error instanceof ExpectedCliError && error.message.includes('ENOENT')) return undefined;
		throw error;
	}
}

/** The approved artboards of a page being drawn again, rendered into the run as pictures. */
async function approvedPictures(root: string, name: string, browser: Browser, run: string) {
	const design = await savedPageDesign(root, name);
	const paths: string[] = [];
	for (const [i, board] of (design?.artboards ?? []).entries()) {
		const html = await design!.tree.read(board.path);
		const size = artboardSize(html);
		if (!size) throw new ExpectedCliError(board.path + ' declares no artboard size.');
		const path = join(run, 'approved-' + i + '.png');
		await withArtboardPage(browser, { html, size }, async (page) =>
			writeFile(path, await page.screenshot())
		);
		paths.push(path);
	}
	return paths;
}

const shown = z.object({ title: z.string() });

async function asked({ name, options, call }: SourceAsk) {
	if (options.goal?.trim()) return options.goal.trim();
	if (!options.from) return 'The ' + name + ' page.';
	return shown.parse(JSON.parse(await call(['show', options.from, '--json']))).title;
}

/**
 * What a page is drawn from: the request with the project's design rules, and the reference
 * pictures given with --reference, or the approved artboards when an approved page is redrawn.
 */
export async function drawSources(
	ask: SourceAsk,
	browser: Browser,
	run: string
): Promise<DrawSources> {
	const { root, name, options } = ask;
	const given = options.reference ?? [];
	const paths =
		given.length || !options.redraw ? given : await approvedPictures(root, name, browser, run);
	const brief = [
		'The request: ' + (await asked(ask)),
		'Follow the project design rules:\n- ' + uiDesignGuide.rules.join('\n- '),
		'Follow the Harness product and layout rules:\n- ' +
			(await designProductRules(root)).join('\n- ')
	].join('\n\n');
	return { brief, pictures: await readReferences(root, paths) };
}
