// @harness-uid u_kw7hf3onif
import { copyFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildPartRows } from './buildPartRows';
import { elementBoxes } from './designCropCandidates';
import type { CropRect } from './designCropCandidates.types';
import { narrowView, phoneRows } from './designPhone';
import { phoneOwners } from './designPhoneShares';
import { pageLooks } from './designLook';
import { showArtboard } from './designPlanArtboard';
import { replaceCrop, savePicture } from './designPlanPictures';
import { savePlanLooks } from './designSavedLooks';
import type {
	DarkBoards,
	PutImage,
	SizeBoards,
	PartViews,
	PlanSizes,
	SizeAsked,
	SizeCapture,
	SizeView
} from './designSizePictures.types';
import { darkFile, drawsDark, inTheme, sizeName, sizeNames, themeNames } from './designSizes';
import type { NarrowSize, ThemeName } from './designSizes';
import { captureLayoutCrops } from './layoutCrops';
import { paddedCropBoxes } from './paddedCropBoxes';
import type { DesignSight } from './part-tester/designSight.types';
import { phoneCropBox } from './part-tester/partEyePhone';
import { partSightGlobal, partSightScript } from './part-tester/partSightScript';

/** Pure: what the plan hands over, as the capture reads it. */
function captureOf({ design, review, stages, ...asked }: SizeAsked): SizeCapture {
	return {
		...{ page: asked.page, run: asked.run, name: asked.name, boards: asked.boards },
		paths: design.artboards.map((artboard) => artboard.path),
		primaryBlob: design.artboards[0]?.blob,
		...{ crops: review.pictures, visual: review.visual },
		sections: stages.main.sections.map((section) => section.name),
		layouts: asked.boards[0].layouts
	};
}

/** Pure: which approved artboard draws each size: the first is the desktop one. */
function sizeBoards({ boards, paths }: Pick<SizeCapture, 'boards' | 'paths'>): SizeBoards {
	const narrow = (size: NarrowSize) => {
		const at = boards.findIndex(
			(board, index) => index > 0 && narrowView(board.html, size, paths[index])
		);
		return at < 0 ? {} : { [size]: at };
	};
	return { desktop: 0, ...narrow('tablet'), ...narrow('phone') };
}

/** Every artboard that draws a dark theme, pictured in it beside its light picture. */
async function darkBoards({ page, run, boards, primaryBlob }: SizeCapture): Promise<DarkBoards> {
	const dark: DarkBoards = new Map();
	for (const [index, board] of boards.entries()) {
		if (!drawsDark(board.html)) continue;
		await showArtboard(page, inTheme(board.html, 'dark'));
		const bytes = await page.screenshot({ animations: 'disabled' });
		const { file, name } = board.picture;
		dark.set(index, await savePicture(run, darkFile(file), name, bytes));
		if (index === 0 && primaryBlob) {
			const meta = {
				blob: primaryBlob,
				viewport: board.viewport,
				theme: 'dark' as const,
				elements: board.elements
			};
			await savePlanLooks(run, meta, await pageLooks(page));
		}
	}
	return dark;
}

/** The desktop crops cut again from the dark artboard, at the same places as their light ones. */
async function desktopTwins({ page, run, boards, crops, visual }: SizeCapture, dark: DarkBoards) {
	const source = dark.get(0);
	if (!source) return;
	const { elements, picture } = boards[0];
	for (const [index, crop] of crops.entries()) {
		// The page's own picture is the whole artboard, already pictured.
		if (index === 0 || crop.file === picture.file) continue;
		const { elementIds: ids = [], separate } = visual[index];
		const boxes: CropRect[] =
			separate && ids.length > 1
				? paddedCropBoxes(elements, elementBoxes(elements, ids, true), picture)
				: [{ x: crop.x, y: crop.y, width: crop.width, height: crop.height }];
		await replaceCrop(page, source, { boxes, name: crop.name, file: darkFile(crop.file) }, run);
	}
}

/** The layout crops cut again, by the plan's own layout capture, from the dark artboards. */
async function layoutTwins({ page, run, boards, layouts }: SizeCapture, dark: DarkBoards) {
	const themed = layouts.filter((layout) => dark.has(layout.artboardIndex));
	if (!themed.length) return;
	const night = boards.map((board, index) => {
		const picture = dark.get(index);
		return picture ? { ...board, html: inTheme(board.html, 'dark'), picture } : board;
	});
	const folder = await mkdtemp(join(tmpdir(), 'harness-plan-dark-'));
	try {
		await captureLayoutCrops({ page, boards: night, run: folder }, themed);
		for (const { image } of themed) await copyFile(join(folder, image), join(run, darkFile(image)));
	} finally {
		await rm(folder, { recursive: true, force: true });
	}
}

/** The texts and controls one narrow artboard shows, read by script at its size. */
async function narrowRows({ page, boards }: SizeCapture, index: number) {
	await showArtboard(page, boards[index].html);
	await page.evaluate(await partSightScript());
	const sight = await page.evaluate(
		(global) =>
			(globalThis as unknown as Record<string, { designSight(): DesignSight }>)[
				global
			].designSight(),
		partSightGlobal
	);
	return phoneRows(sight);
}

/** Each section's share of one narrow artboard, cut from it in both themes where it draws any. */
async function narrowCrops(ctx: SizeCapture, size: NarrowSize, index: number, dark: DarkBoards) {
	const { page, run, name, boards, sections } = ctx;
	const parts = sections.map((part) => ({ name: part, description: part, usedBy: [name] }));
	const visual = ctx.visual.map((row) => ({ name: row.name, elementIds: row.elementIds ?? [] }));
	const read = { main: parts, shared: [], data: [], visual, elements: boards[0].elements };
	const drawn = await narrowRows(ctx, index);
	const owners = phoneOwners(buildPartRows(read).parts, parts, drawn);
	const cut: { part: string; theme: ThemeName; file: string }[] = [];
	for (const [at, part] of sections.entries()) {
		const own = drawn.filter((_, row) => owners[row].includes(part));
		const box = phoneCropBox(own, boards[index].viewport);
		if (!box) continue;
		for (const theme of themeNames) {
			const source = theme === 'light' ? boards[index].picture : dark.get(index);
			if (!source) continue;
			const light = `main-${at}.${size}.png`;
			const file = theme === 'light' ? light : darkFile(light);
			await replaceCrop(page, source, { boxes: [box], name: part, file }, run);
			cut.push({ part, theme, file });
		}
	}
	return cut;
}

/** Pure: each size in each theme as the plan pictured it, or why it did not. */
function sizeViews(
	{ boards, paths }: SizeCapture,
	found: SizeBoards,
	dark: DarkBoards
): SizeView[] {
	return sizeNames.flatMap((size) =>
		themeNames.map((theme): SizeView => {
			const index = found[size];
			if (index === undefined)
				return { size, theme, why: `the approved design has no ${size} artboard` };
			const { viewport, picture } = boards[index];
			const drawn = {
				artboard: paths[index],
				viewport: `${viewport.width}x${viewport.height}`
			};
			const image = theme === 'light' ? picture.file : dark.get(index)?.file;
			if (!image)
				return { size, theme, ...drawn, why: 'the approved artboard draws no dark theme' };
			return { size, theme, ...drawn, image };
		})
	);
}

/** The pictures the desktop crops and the layout crops have, by size and theme. */
function cropViews({ boards, crops, layouts }: SizeCapture, dark: DarkBoards, put: PutImage) {
	const both = (part: string, index: number, file: string) => {
		const size = index === 0 ? 'desktop' : sizeName(boards[index].viewport.width);
		put(part, size, 'light', file);
		if (dark.has(index)) put(part, size, 'dark', darkFile(file));
	};
	for (const crop of crops) both(crop.name, 0, crop.file);
	for (const layout of layouts) both(layout.name, layout.artboardIndex, layout.image);
}

/**
 * Once the desktop crops are checked, the plan pictures every size in both themes by script: no
 * model is called. Each approved artboard is pictured in the dark theme when it draws one, every
 * desktop and layout crop is cut again from it, and each section's share of the tablet and phone
 * artboards is cut in both themes.
 */
export async function planSizePictures(asked: SizeAsked): Promise<PlanSizes> {
	const ctx = captureOf(asked);
	const found = sizeBoards(ctx);
	const dark = await darkBoards(ctx);
	await desktopTwins(ctx, dark);
	await layoutTwins(ctx, dark);
	const parts = new Map<string, PartViews>();
	const put: PutImage = (part, size, theme, file) => {
		const held = parts.get(part) ?? { part, images: {} };
		held.images[size] = { ...held.images[size], [theme]: file };
		parts.set(part, held);
	};
	cropViews(ctx, dark, put);
	const views = sizeViews(ctx, found, dark);
	for (const view of views)
		if (view.size !== 'desktop' && view.image) put(ctx.name, view.size, view.theme, view.image);
	for (const size of ['tablet', 'phone'] as const) {
		const index = found[size];
		if (index === undefined) continue;
		for (const cut of await narrowCrops(ctx, size, index, dark))
			put(cut.part, size, cut.theme, cut.file);
	}
	return { views, parts: [...parts.values()] };
}
