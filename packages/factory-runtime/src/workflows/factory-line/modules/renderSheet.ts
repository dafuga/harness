// @harness-uid u_rsm7dk2vpx
import { z } from 'zod';
import { moduleSettings } from './moduleSettings';
import type {
	RenderedShot,
	RenderSheetRequest,
	RenderSheetSettings,
	SheetBrowser,
	SheetElement,
	SheetPage,
	SheetShot
} from './renderSheet.types';

const schema = z.strictObject({ measure: z.enum(['none', 'scroll-width', 'elements']) });

const VISIBLE_ELEMENTS = `Array.from(document.body.querySelectorAll('*'))
	.filter((el) => el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }))
	.map((el) => ({ tag: el.localName, id: el.id, className: el.getAttribute('class') ?? '' }))`;

async function measured(page: SheetPage, measure: RenderSheetSettings['measure']) {
	if (measure === 'scroll-width')
		return { scrollWidth: Number(await page.evaluate('document.documentElement.scrollWidth')) };
	if (measure === 'elements')
		return { elements: (await page.evaluate(VISIBLE_ELEMENTS)) as SheetElement[] };
	return {};
}

async function shoot(
	browser: SheetBrowser,
	html: string,
	{ width, height, path, fullPage }: SheetShot,
	measure: RenderSheetSettings['measure']
): Promise<RenderedShot> {
	const context = await browser.newContext({
		viewport: { width, height },
		deviceScaleFactor: 1,
		javaScriptEnabled: false
	});
	try {
		await context.route('**/*', (route) => route.abort());
		const page = await context.newPage();
		await page.setContent(html, { waitUntil: 'load' });
		await page.screenshot({ path, fullPage, animations: 'disabled' });
		return { path, ...(await measured(page, measure)) };
	} finally {
		await context.close();
	}
}

/** Picture one HTML sheet offline at 1x: no scripts, no network, one browser for all shots. */
export function renderSheet(settings: RenderSheetSettings) {
	const { measure } = moduleSettings('render-sheet', schema, settings);
	return async ({ launch, html, shots }: RenderSheetRequest): Promise<RenderedShot[]> => {
		const browser = await launch();
		try {
			const rendered: RenderedShot[] = [];
			for (const shot of shots) rendered.push(await shoot(browser, html, shot, measure));
			return rendered;
		} finally {
			await browser.close();
		}
	};
}
