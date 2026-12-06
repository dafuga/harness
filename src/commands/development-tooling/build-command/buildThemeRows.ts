// @harness-uid u_kw7hf3onif
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { ExpectedCliError } from '../../../core/errors';
import { contractGate } from './buildGateScope';
import { withUnshownUses } from './buildPartUses';
import { withCrops } from './buildPartCrops';
import { withInnerContent } from './buildPartInner';
import { onBoard } from './buildLayoutSlot';
import { readLayoutBoards } from './buildLayoutBoards';
import { withDesignLooks } from './buildPartLooks';
import { buildPartRows } from './buildPartRows';
import type { BuildRows } from './buildPartRows.types';
import type { PlanPart } from './buildTask.types';
import type { ThemeInput } from './buildThemeRows.types';
import { withThemeColours } from './buildThemeTokens';
import { readDesignLooks } from './designLook';
import { readNarrowDesign, withNarrow } from './designPhone';
import { artboardPicture } from './designRender';
import { darkFile, drawsDark, themedFile, type ThemeName } from './designSizes';
import { readPageDesign } from './pageDesignManifest';

/** The planned parts with the picture each is held against: a page without one, the whole artboard's. */
async function picturedParts(input: ThemeInput, theme: ThemeName) {
	const { root, plan, pages } = input;
	const whole = await artboardPicture(root, plan.folder);
	return [...plan.main, ...plan.shared].map((part: PlanPart) => {
		const image = pages.includes(part) && !part.image ? whole : part.image;
		return image ? { ...part, image: themedFile(image, theme) } : part;
	});
}

/**
 * Every part's rows as the approved artboards draw them in one theme, read by script: the look of
 * each element, each colour named as the app theme's token, the design picture the part is held
 * against and where its crop draws the content of its box. Nothing of the narrow sizes yet.
 */
async function readThemeRows(input: ThemeInput, theme: ThemeName) {
	const { root, plan, visual, elements, target } = input;
	const { main, shared, data } = plan;
	// A layout part of another artboard (a phone tab bar) is read from that artboard, at its size.
	const boards = await readLayoutBoards(root, plan, theme);
	const read = { main, shared, data, visual, elements, boards };
	const base = withUnshownUses(buildPartRows(read), read);
	// The plan holds rectangles only: how each element looks is read again from the artboard.
	const design = await readDesignLooks(root, plan.name, elements, {
		folder: plan.folder,
		theme,
		designRevision: plan.designRevision
	});
	// Each colour is named as the app theme's token of that value: a worker writes no literal.
	const tokens = 'tokens' in design ? design.tokens : undefined;
	const looks = withDesignLooks(base, read, design);
	const named = await withThemeColours(looks, root, target, { design: tokens, theme });
	// Each part is held against its design picture, or marked with why it has none.
	const held = (image: string) => existsSync(join(root, plan.folder, image));
	const pictured = withCrops(named, await picturedParts(input, theme), held, elements);
	// A crop tells what no element box does: where the content of a painted box sits inside it.
	const rows: BuildRows = await withInnerContent(pictured, join(root, plan.folder));
	return { rows, boards };
}

/**
 * Why a plan cannot be judged in the dark theme, or nothing when it can: its approved desktop
 * artboard draws a dark theme and its run folder pictured it. A plan from before dark pictures
 * were kept is judged in the light theme alone, and says so.
 */
async function darkReason({ root, plan }: ThemeInput): Promise<string | undefined> {
	try {
		const design = await readPageDesign(root, plan.name);
		if (!drawsDark(await design.tree.read(design.artboards[0].path)))
			return 'the approved design draws no dark theme';
	} catch (error) {
		return error instanceof Error ? error.message.split('\n')[0] : String(error);
	}
	const picture = darkFile(await artboardPicture(root, plan.folder));
	return existsSync(join(root, plan.folder, picture))
		? undefined
		: 'the plan pictured no dark theme: plan the page again to judge it';
}

/**
 * The rows with what the approved tablet and phone artboards show in one theme. At those sizes
 * the page is that artboard, read whole; each section is its share of it, judged before the page.
 */
async function withScreens(rows: BuildRows, input: ThemeInput, theme: ThemeName) {
	const { root, plan, pages } = input;
	const sections = [
		...plan.main.filter((part) => !pages.includes(part)),
		...plan.shared.filter((part) => part.kind === 'layout' && !part.backdrop && !onBoard(part))
	];
	const owners = { pages: pages.map((part) => part.name), sections };
	const read = (size: 'phone' | 'tablet') => readNarrowDesign(root, plan.name, size, theme);
	const phoned = withNarrow(rows, owners, await read('phone'));
	return withNarrow(phoned, owners, await read('tablet'), 'tablet');
}

/** One theme's rows, refused by the contract gates before any worker is paid. */
async function gated(input: ThemeInput, theme: ThemeName, selected?: string[]) {
	const read = await readThemeRows(input, theme);
	const { block, said } = contractGate(read.rows, input.plan, selected);
	if (block) throw new ExpectedCliError(theme === 'dark' ? `In the dark theme: ${block}` : block);
	return { ...read, said };
}

/**
 * The rows of both themes past their gates: the light ones, and the dark ones or why the plan is
 * not judged in the dark theme. What a gate leaves out in the dark theme is noted as such.
 */
export async function gatedThemes(input: ThemeInput, selected?: string[]) {
	const light = await gated(input, 'light', selected);
	const why = await darkReason(input);
	const dark = why ?? (await gated(input, 'dark', selected));
	const night = typeof dark === 'string' ? [] : (dark.said.notes ?? []);
	const notes = [...(light.said.notes ?? []), ...night.map((note) => `dark theme: ${note}`)];
	return { light, dark, said: notes.length ? { notes } : {} };
}

/** The rows a build fixes, with every size of both themes, and the other artboards they name. */
export async function sizedThemes(
	input: ThemeInput,
	themes: Awaited<ReturnType<typeof gatedThemes>>
) {
	const { light, dark } = themes;
	const lit = await withScreens(light.rows, input, 'light');
	if (typeof dark === 'string') return { rows: withDarkRows(lit, dark), boards: light.boards };
	const night = await withScreens(dark.rows, input, 'dark');
	return { rows: withDarkRows(lit, night), boards: [...light.boards, ...dark.boards] };
}

/** Pure: each part with its dark rows beside it, or why the build judges no dark theme. */
function withDarkRows(rows: BuildRows, dark: BuildRows | string): BuildRows {
	if (typeof dark === 'string') return { ...rows, dark };
	const parts = rows.parts.map((part) => {
		const own = dark.parts.find((other) => other.part === part.part);
		return own ? { ...part, dark: own } : part;
	});
	return { ...rows, parts };
}
