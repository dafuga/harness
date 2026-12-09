// @harness-uid u_kw7hf3onif
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Browser } from '@playwright/test';
import { z } from 'zod';
import { ExpectedCliError } from '../../../core/errors';
import { uiDesignGuide } from '../../../guides/development-tooling/uiDesign';
import { artboardSize } from '../../../../packages/reports/src/utils/planning-collaboration/artboardSize';
import { fillArtboardPlaceholders } from './artboardPlaceholders';
import { readReferences } from './designReferenceArtboards';
import { designProductRules } from './designProductRules';
import { withArtboardPage } from './designReferenceRender';
import { readPageDesign } from './pageDesignManifest';
import { readReviewedArtboards } from './reviewFeedback';
import { loadSharedShell, usesHubShell } from './designSharedShell';
import type { ReferenceLayout } from './designReferenceArtboards.types';
import type { DrawSources, SourceAsk } from './designDrawSources.types';

const layoutFromFile = (file: string): ReferenceLayout | undefined => {
	const clean = file
		.replace(/\.html$/i, '')
		.trim()
		.toLowerCase();
	const match = /(?:^|:\s*)(desktop|tablet|phone)$/.exec(clean);
	return (match?.[1] as ReferenceLayout | undefined) ?? undefined;
};

/** The saved approved design of a page; undefined when none was ever saved. */
export async function savedPageDesign(root: string, name: string) {
	try {
		return await readPageDesign(root, name);
	} catch (error) {
		if (error instanceof ExpectedCliError && error.message.includes('ENOENT')) return undefined;
		throw error;
	}
}

async function renderBoards(
	boards: { html: string }[],
	browser: Browser,
	run: string,
	prefix: string
) {
	const paths: string[] = [];
	for (const [i, board] of boards.entries()) {
		const size = artboardSize(board.html);
		if (!size) continue;
		const path = join(run, `${prefix}-${i}.png`);
		await withArtboardPage(browser, { html: board.html, size }, async (page) =>
			writeFile(path, await page.screenshot())
		);
		paths.push(path);
	}
	return paths;
}

/** The approved artboards of a page being drawn again, rendered into the run as pictures and HTML. */
async function approvedSources(root: string, name: string, browser: Browser, run: string) {
	const design = await savedPageDesign(root, name);
	const boards = await Promise.all(
		(design?.artboards ?? []).map(async (b) => ({
			file: b.name,
			html: fillArtboardPlaceholders(await design!.tree.read(b.path))
		}))
	);
	const reworkHtml: Partial<Record<ReferenceLayout, string>> = {};
	for (const board of boards) {
		const layout = layoutFromFile(board.file);
		if (layout) reworkHtml[layout] = board.html;
	}
	const paths = await renderBoards(boards, browser, run, 'approved');
	return { paths, reworkHtml: Object.keys(reworkHtml).length ? reworkHtml : undefined };
}

async function reworkSources(ask: SourceAsk, browser: Browser, run: string) {
	const canvas = ask.rework?.canvas;
	if (!canvas) return { paths: [] as string[], reworkHtml: undefined };
	const boards = await readReviewedArtboards(ask.root, {
		name: ask.name,
		canvas,
		commit: ask.rework?.previousCommit
	});
	const reworkHtml: Partial<Record<ReferenceLayout, string>> = {};
	for (const board of boards) {
		const layout = layoutFromFile(board.file);
		if (layout) reworkHtml[layout] = board.html;
	}
	const paths = await renderBoards(boards, browser, run, 'reviewed');
	return { paths, reworkHtml: Object.keys(reworkHtml).length ? reworkHtml : undefined };
}

const shown = z.object({ title: z.string() });

async function asked({ name, options, call }: SourceAsk) {
	if (options.goal?.trim()) return options.goal.trim();
	if (!options.from) return 'The ' + name + ' page.';
	return shown.parse(JSON.parse(await call(['show', options.from, '--json']))).title;
}

async function sourcePictures(
	ask: SourceAsk,
	browser: Browser,
	run: string
): Promise<{
	paths: string[];
	reworkHtml?: Partial<Record<ReferenceLayout, string>>;
	fromApprovedRedraw?: boolean;
}> {
	const given = ask.options.reference ?? [];
	if (given.length) return { paths: given };
	if (ask.rework?.canvas) return reworkSources(ask, browser, run);
	if (ask.options.redraw)
		return {
			...(await approvedSources(ask.root, ask.name, browser, run)),
			fromApprovedRedraw: true
		};
	return { paths: [] as string[] };
}

/**
 * What a page is drawn from: the request with the project's design rules, any review feedback
 * from Daniel unchanged, and the reference pictures (or reviewed artboards on a rework).
 */
export async function drawSources(
	ask: SourceAsk,
	browser: Browser,
	run: string
): Promise<DrawSources> {
	const { root, options, rework } = ask;
	const { paths, reworkHtml, fromApprovedRedraw } = await sourcePictures(ask, browser, run);
	const feedback = rework?.feedback ?? options.feedback;
	const isHub = usesHubShell(ask.name);
	const brief = [
		'The request: ' + (await asked(ask)),
		...(feedback
			? [
					'Review comments from Daniel (rework the existing design to address ONLY what these notes ask for; keep all prior content, list items, labels, action buttons, and font family intact):\n' +
						feedback
				]
			: []),
		'Follow the project design rules:\n- ' + uiDesignGuide.rules.join('\n- '),
		'Follow the Harness product and layout rules:\n- ' +
			(await designProductRules(root, { includeHubShell: isHub })).join('\n- ')
	].join('\n\n');
	const sharedShell = isHub ? await loadSharedShell(root) : undefined;
	return {
		brief,
		pictures: await readReferences(root, paths),
		...(reworkHtml ? { reworkHtml } : {}),
		...(feedback ? { hasRework: true, reworkFeedback: feedback } : {}),
		...(fromApprovedRedraw ? { fromApprovedRedraw: true } : {}),
		...(sharedShell ? { sharedShell } : {})
	};
}
