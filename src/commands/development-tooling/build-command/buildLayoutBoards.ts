// @harness-uid u_kw7hf3onif
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fillArtboardPlaceholders } from './artboardPlaceholders';
import type { LayoutBoard } from './buildLayoutBoard.types';
import type { LayoutView } from './buildLayout.types';
import { onBoard } from './buildLayoutSlot';
import type { PlanPart, PublishedPlan } from './buildTask.types';
import { renderedCropBoxes } from './designCropCandidates';
import { pageLooks } from './designLook';
import { inTheme, themedFile, type ThemeName } from './designSizes';
import { inspectPlanBoard } from './designPlanArtboard';
import { readPageDesign } from './pageDesignManifest';

/** One artboard of the approved design, rendered at the size the plan measured it at. */
async function readBoard(
	root: string,
	name: string,
	part: PlanPart,
	theme: ThemeName
): Promise<LayoutBoard> {
	const index = part.artboardIndex!;
	try {
		const viewport: LayoutView | undefined = part.viewport;
		if (!viewport) throw new Error(`the plan gives no size for artboard ${index}`);
		const design = await readPageDesign(root, name);
		const board = design.artboards[index];
		if (!board) throw new Error(`the approved design has no artboard ${index}`);
		if (part.artboard && part.artboard !== board.path)
			throw new Error(`artboard ${index} of the approved design is ${board.path}`);
		const html = inTheme(fillArtboardPlaceholders(await design.tree.read(board.path)), theme);
		return await inspectPlanBoard(root, html, async (page) => {
			await page.setViewportSize(viewport);
			const elements = await renderedCropBoxes(page);
			const { looks } = await pageLooks(page);
			const file = themedFile(`artboard-${index}.html`, theme);
			return { index, file, html, viewport, elements, looks };
		});
	} catch (error) {
		const said = error instanceof Error ? error.message : String(error);
		return { index, reason: said.split('\n')[0].trim().slice(0, 240) };
	}
}

/**
 * The artboards beside the desktop one that the plan draws layout parts on (a phone tab bar's):
 * each read by script at the size its row gives, no model called. Whatever stops a reading is a
 * reason: its parts are then left unread and the build stops before they are worked.
 */
export async function readLayoutBoards(
	root: string,
	plan: PublishedPlan,
	theme: ThemeName = 'light'
) {
	const parts = [...plan.main, ...plan.shared].filter(onBoard);
	const boards: LayoutBoard[] = [];
	for (const part of parts)
		if (!boards.some((board) => board.index === part.artboardIndex))
			boards.push(await readBoard(root, plan.name, part, theme));
	return boards;
}

/** Save each artboard's markup beside the rows: the tester holds a crop against that render. */
export async function saveLayoutBoards(root: string, folder: string, boards: LayoutBoard[]) {
	const read = boards.flatMap((board) => ('html' in board && board.html ? [board] : []));
	await Promise.all(read.map((board) => writeFile(join(root, folder, board.file), board.html!)));
	return read.map((board) => `${folder}/${board.file}`);
}
