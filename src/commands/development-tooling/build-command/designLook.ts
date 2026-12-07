// @harness-uid u_kw7hf3onif
import { inTheme } from './designSizes';
import type { ShownDesign } from './designSizes.types';
import { hostname } from 'node:os';
import type { Page } from '@playwright/test';
import type { DesignBox, DesignElement, MovedElement } from './buildPartRows.types';
import { renderedCropBoxes } from './designCropCandidates';
import { hostDriftWords, hostTextDrift } from './designHostDrift';
import type { DesignLooks, DesignReader } from './designLook.types';
import { inspectPlanBoard } from './designPlanArtboard';
import { measureScheme, savedPlanRender } from './designRender';
import { savedPlanLooks } from './designSavedLooks';
import { readPageDesign } from './pageDesignManifest';
import { partSightGlobal, partSightScript } from './part-tester/partSightScript';

/** The size the plan measured the artboard at: the one it declares, else the desktop size. */
async function fitArtboard(page: Page) {
	const meta = page.locator('meta[name="artboard-size"]').first();
	const size = await meta.getAttribute('content', { timeout: 1000 }).catch(() => null);
	const bounds = /^(\d{2,4})x(\d{2,4})$/i.exec(size ?? '');
	const [width, height] = bounds ? [Number(bounds[1]), Number(bounds[2])] : [1440, 900];
	await page.setViewportSize({ width, height });
	return { width, height };
}

const same = (one: DesignBox, other: DesignBox) =>
	(['x', 'y', 'width', 'height'] as const).every((side) => Math.abs(one[side] - other[side]) <= 1);
const oid = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/;

/** What finds a loose text run again: the element it lies in, and its words. */
const runKey = ({ parent, text }: Partial<DesignElement>) => `${parent}\n${text}`;

/**
 * Pure: the plan elements a fresh render of the artboard does not draw where the plan read them,
 * in plan order, each with both of its boxes. None when every element is found again in place.
 * An element is found by its id, its place in the document. A loose text run has no such place:
 * its number counts the rows listed before it, which another listing of the same artboard need
 * not share, so it is found by its element and its words, runs alike in the order drawn.
 */
export function artboardDrift(
	plan: DesignElement[],
	fresh: (Partial<DesignElement> & { id: string; rect: DesignBox })[]
): MovedElement[] {
	const now = new Map(fresh.map((element) => [element.id, element.rect]));
	const runs = new Map<string, DesignBox[]>();
	for (const element of fresh.filter(({ tag }) => tag === 'text'))
		runs.set(runKey(element), [...(runs.get(runKey(element)) ?? []), element.rect]);
	return plan.flatMap((element) => {
		const { id, rect } = element;
		const run = element.tag === 'text' ? runs.get(runKey(element))?.shift() : undefined;
		const seen = run ?? (runs.size && element.tag === 'text' ? undefined : now.get(id));
		if (seen && same(seen, rect)) return [];
		return [{ id, plan: rect, ...(seen ? { now: seen } : {}) }];
	});
}

/**
 * The moved elements less the text this computer's fonts only drew wider than the plan's did,
 * which is logged as host text drift and kept with the reading. A plan that does not say where
 * it measured was measured on another computer.
 */
function allowHostDrift(plan: DesignElement[], found: MovedElement[], host?: string) {
	const hosts = { ...(host ? { plan: host } : {}), here: hostname() };
	const { moved, drift } = hostTextDrift(plan, found, hosts);
	if (!drift.length) return { moved };
	const where = { plan: host ?? 'an unrecorded computer', here: hosts.here };
	const hostDrift = { ...where, ids: drift.map(({ id }) => id) };
	process.stderr.write(`${hostDriftWords(hostDrift)}\n`);
	return { moved, hostDrift };
}

/** The approved desktop artboard as the design tree holds it: its blob, and its markup. */
async function approvedArtboard(root: string, name: string) {
	const design = await readPageDesign(root, name);
	const [board] = design.artboards;
	return {
		blob: board.blob,
		revision: design.revision,
		markup: () => design.tree.read(board.path)
	};
}

/**
 * A render saved from another version of the design proves nothing of the approved one, and a
 * tree numbered or measured by another scheme cannot be held against this build's reading:
 * both are refused, never reported as moved elements.
 */
function sameDesign(
	saved: { blob: string; scheme?: string } | undefined,
	approved: { blob: string; revision: string },
	designRevision?: string
) {
	if (saved?.scheme && saved.scheme !== measureScheme)
		throw new Error(
			`The plan numbers and measures its elements by a scheme this build does not know (${saved.scheme}, not ${measureScheme})`
		);
	if (designRevision && oid.test(designRevision) && designRevision !== approved.revision)
		throw new Error(
			`The plan was made from another version of the design: plan design commit ${designRevision.slice(0, 8)}, the approved one is ${approved.revision.slice(0, 8)}`
		);
	if (saved && saved.blob !== approved.blob)
		throw new Error(
			`The plan was made from another version of the design: its saved render is of artboard ${saved.blob.slice(0, 8)}, the approved one is ${approved.blob.slice(0, 8)}`
		);
}

/**
 * One pass in an artboard's page: each element's look by its id, a position in the document,
 * with the style it draws when it draws any, and the colour tokens the artboard declares.
 */
export async function pageLooks(page: Page, given?: string) {
	await page.evaluate(given ?? (await partSightScript()));
	const { looks, tokens } = await page.evaluate((global) => {
		const sight = (globalThis as unknown as Record<string, DesignReader>)[global];
		const [styles, fields] = [sight.designStyles(), sight.designFields()];
		const looks = sight.designLooks().map((look, at) => ({
			...look,
			...(styles[at] ? { style: styles[at] } : {}),
			...(fields[at] ? { field: fields[at] } : {})
		}));
		return { looks, tokens: sight.themeTokens() };
	}, partSightGlobal);
	const byId = new Map(looks.map((look, index) => [`e${index + 1}`, look]));
	return { looks: byId, tokens, count: looks.length };
}

/** Returns the stored plan looks when they match the approved artboard blob and measure scheme. */
async function storedDesignLooks(
	from: { root: string; folder?: string; theme: 'light' | 'dark' },
	plan: DesignElement[],
	blob: string
): Promise<DesignLooks | undefined> {
	const stored = await savedPlanLooks(from.root, from.folder, from.theme, plan);
	if (stored?.blob !== blob || stored.scheme !== measureScheme) return undefined;
	const { looks, tokens, viewport, count } = stored;
	const read = { blob, viewport, elements: count, scheme: measureScheme };
	return { looks, moved: [], tokens, read };
}

/**
 * How the approved desktop artboard draws every element of the plan, read again by script: no
 * model is called. A plan run that saved the render it measured (`folder` holds it) is read from
 * that exact markup at that exact size; an older plan from the design tree, at the size the
 * artboard declares; a render saved from another version of the approved design is refused.
 * What was read is recorded for the rows: the artboard's blob, the size, the elements. Ids are positions in the document, so the same file gives the same ids. A
 * plan element the artboard does not draw at the plan's rectangle is named as moved: its own
 * look is left unread. Whatever stops the whole reading is a reason, never an error; the build
 * stops on either, for a look that was not read can never pass.
 */
export async function readDesignLooks(
	root: string,
	name: string,
	plan: DesignElement[],
	source?: string | (ShownDesign & { designRevision?: string })
): Promise<DesignLooks> {
	try {
		const {
			folder,
			theme = 'light',
			designRevision
		} = typeof source === 'string' ? { folder: source } : (source ?? {});
		const saved = await savedPlanRender(root, folder);
		const approved = await approvedArtboard(root, name);
		sameDesign(saved, approved, designRevision);
		const stored = await storedDesignLooks({ root, folder, theme }, plan, approved.blob);
		if (stored) return stored;
		const html = inTheme(saved?.html ?? (await approved.markup()), theme);
		const script = await partSightScript();
		return await inspectPlanBoard(root, html, async (page) => {
			if (saved) await page.setViewportSize(saved.viewport);
			const viewport = saved?.viewport ?? (await fitArtboard(page));
			const found = artboardDrift(plan, await renderedCropBoxes(page));
			const { moved, hostDrift } = allowHostDrift(plan, found, saved?.host);
			const { looks: byId, tokens, count } = await pageLooks(page, script);
			const scheme = measureScheme;
			const read = {
				blob: approved.blob,
				viewport,
				elements: count,
				scheme,
				...(hostDrift ? { hostDrift } : {})
			};
			return { looks: byId, moved, tokens, read };
		});
	} catch (error) {
		const said = error instanceof Error ? error.message : String(error);
		return { reason: said.split('\n')[0].trim().slice(0, 240) };
	}
}
