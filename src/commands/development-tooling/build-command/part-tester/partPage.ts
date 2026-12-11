// @harness-uid u_kw7hf3onif
import { chromium, type Browser, type Page } from '@playwright/test';
import type { DesignBox } from '../buildPartRows.types';
import { clipped, elementBoxes, renderedCropBoxes } from '../designCropCandidates';
import { closeChromium } from '../../../../services/planning-collaboration/design-canvas-service/closeChromium';
import { captureLaunch, type TextMode } from './captureText';
import { interactIn } from './partInteractRun';
import type { LayoutCopy, LayoutMark } from './partLayout.types';
import type { BoardShot, ProofShot } from './partPicture.types';
import { screenFacts } from './partPhoneGround';
import { slotMark } from './partShell';
import { partSightGlobal } from './partSightScript';
import type { PartLook, PartPage } from './partTester.types';
import type { Edges, PageSight, WantedRow } from './partVisibility.types';

/**
 * The built part alone, as its design crop shows it: on the colour the crop has around the
 * part and with the same room on each side. Gives the part's own box inside the saved picture.
 * A part without a box of its own, the page, is pictured as the viewport shows it.
 */
async function proofPicture(
	page: Page,
	{ shot, room, backdrop, whole, own }: ProofShot,
	built: () => Promise<PageSight['built']>
): Promise<DesignBox | undefined> {
	const view = page.viewportSize();
	if (whole && view) {
		await page.screenshot({ path: shot });
		return { x: 0, y: 0, ...view };
	}
	await page.evaluate(
		([pad, back]) => {
			const part = globalThis.document.querySelector<HTMLElement>('#part');
			if (part) part.style.margin = `${pad}px`;
			for (const el of [globalThis.document.documentElement, globalThis.document.body])
				if (back) el.style.setProperty('background', back, 'important');
		},
		[Math.max(...room), backdrop ?? ''] as const
	);
	const edges = await built();
	if (!edges) return undefined;
	const [left, top, right, bottom] = edges;
	// The pixels the browser paints the part in, as its design cut is measured: every pixel its
	// box reaches into takes in a row or a column of the ground, a pixel larger than that cut.
	const seen = clipped({ left, top, right, bottom }, Infinity, Infinity, true);
	if (!seen) return undefined;
	// A shell's own region lies where its design has it inside what the shell rendered.
	const { x, y, width, height } = own ? { ...own, x: seen.x + own.x, y: seen.y + own.y } : seen;
	const clip = {
		...{ x: x - room[0], y: y - room[1] },
		...{ width: width + room[0] + room[2], height: height + room[1] + room[3] }
	};
	await page.screenshot({ path: shot, clip, fullPage: true });
	return { x: room[0], y: room[1], width, height };
}

/** Where the page shows the placeholder child a layout was passed; null when it shows none. */
const slotEdges = (page: Page) =>
	page.evaluate((mark): Edges | null => {
		const rect = globalThis.document.querySelector(`[${mark}]`)?.getBoundingClientRect();
		return rect?.width && rect.height ? [rect.left, rect.top, rect.right, rect.bottom] : null;
	}, slotMark);

/** The rows of shared layout parts the page draws outside the shared component's own elements. */
const copies = (page: Page, layouts: LayoutMark[]) =>
	page.evaluate(
		([name, asked]) =>
			(
				globalThis as unknown as Record<
					string,
					{ layoutCopies(layouts: LayoutMark[]): LayoutCopy[] }
				>
			)[name].layoutCopies(asked),
		[partSightGlobal, layouts] as const
	);

/** The first screen as a person opens it, before anything is measured or scrolled. */
const firstScreen = async (page: Page, asked?: boolean) =>
	asked ? screenFacts(await page.screenshot()) : undefined;

/** What the page shows beside its rows: copies of shared layouts, a left-out slot, its paint. */
async function besideRows(
	page: Page,
	sight: PageSight,
	{ html, layouts, painted }: Pick<PartLook, 'html' | 'layouts'> & { painted?: PageSight['screen'] }
) {
	if (painted) sight.screen = painted;
	if (layouts?.length) sight.copies = await copies(page, layouts);
	if (html.includes(slotMark)) sight.slot = await slotEdges(page);
}

/**
 * The tester's Chromium. Its text is drawn in gray, as the plan pictures a design; `lcd` leaves
 * LCD text on, only for a part held against a crop stored with LCD text.
 */
function launchChromium(libs?: string, text: TextMode = 'gray') {
	const env = { ...process.env, ...(libs ? { LD_LIBRARY_PATH: libs } : {}) } as Record<
		string,
		string
	>;
	return chromium.launch({ env, ...captureLaunch(text) });
}

/**
 * The box around a part's root elements as the page draws them, measured as the plan measures
 * but in the pixels the browser paints them in. A part lying at a fraction of a pixel, as in a
 * dialog centred at an odd height, reaches into a row its neighbour or the box around it paints:
 * the plan's box takes that row in, and a picture cut by it would show the other's border.
 */
async function rootsBox(page: Page, roots: string[] = []): Promise<DesignBox | undefined> {
	if (!roots.length) return undefined;
	// A root the page does not draw has no box: the part is then looked for by its picture.
	return elementBoxes(await renderedCropBoxes(page, true), roots).at(0);
}

/**
 * A region of a static design page, scripts off, as the plan pictures its artboard, and the box
 * of the part's roots on that page when they are asked for and drawn.
 */
async function boardPicture(browser: Browser, { html, viewport, clip, shot, roots }: BoardShot) {
	const still = { viewport, javaScriptEnabled: false, serviceWorkers: 'block' as const };
	const context = await browser.newContext(still);
	try {
		await context.route('**/*', (route) => route.abort());
		const page = await context.newPage();
		await page.setContent(html, { waitUntil: 'load' });
		await page.screenshot({ path: shot, clip, animations: 'disabled' });
		return await rootsBox(page, roots).catch(() => undefined);
	} finally {
		await context.close();
	}
}

/** Real Chromium with the in-page functions: each look is a fresh page of static markup. */
export async function openPartPage(
	script: string,
	libs?: string,
	text?: TextMode
): Promise<PartPage> {
	const browser = await launchChromium(libs, text);
	return {
		async look({ html, viewport, rows, values, shot, whole, loose, screen, ...rest }: PartLook) {
			const { proof, layouts } = rest;
			const context = await browser.newContext({ viewport });
			try {
				const page = await context.newPage();
				await page.setContent(html, { waitUntil: 'load' });
				const painted = await firstScreen(page, screen);
				await page.addScriptTag({ content: script });
				const see = (wanted: WantedRow[], given: string[], texts: string[]) =>
					page.evaluate(
						([name, ...asked]) =>
							(
								globalThis as unknown as Record<
									string,
									{ sightPage(rows: WantedRow[], values: string[], loose: string[]): PageSight }
								>
							)[name].sightPage(...asked),
						[partSightGlobal, wanted, given, texts] as const
					);
				const sight = await see(rows, values, loose ?? []);
				const picture = whole
					? page.screenshot({ path: shot, fullPage: true })
					: page.locator('#part').screenshot({ path: shot, timeout: 5000 });
				// A part that draws nothing has no picture; its rows already say so.
				await picture.catch(() => undefined);
				await besideRows(page, sight, { html, layouts, painted });
				if (!proof) return sight;
				const built = async () => (await see([], [], [])).built;
				const box = await proofPicture(page, proof, built).catch(() => undefined);
				return { ...sight, ...(box ? { pictured: box } : {}) };
			} finally {
				await context.close();
			}
		},
		board: (input: BoardShot) => boardPicture(browser, input),
		interact: (input) => interactIn(browser, input),
		close: () => closeChromium(browser)
	};
}
