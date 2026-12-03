// @harness-uid u_kw7hf3onif
import { chromium } from '@playwright/test';
import { partSightGlobal } from './partSightScript';
import type { PartLook, PartPage } from './partTester.types';
import type { PageSight, WantedRow } from './partVisibility.types';

/** Real Chromium with the in-page functions: each look is a fresh page of static markup. */
export async function openPartPage(script: string, libs?: string): Promise<PartPage> {
	const env = { ...process.env, ...(libs ? { LD_LIBRARY_PATH: libs } : {}) } as Record<
		string,
		string
	>;
	const browser = await chromium.launch({ env });
	return {
		async look({ html, viewport, rows, values, shot, whole, loose }: PartLook): Promise<PageSight> {
			const context = await browser.newContext({ viewport });
			try {
				const page = await context.newPage();
				await page.setContent(html, { waitUntil: 'load' });
				await page.addScriptTag({ content: script });
				const sight = await page.evaluate(
					([name, wanted, given, texts]) =>
						(
							globalThis as unknown as Record<
								string,
								{ sightPage(rows: WantedRow[], values: string[], loose: string[]): PageSight }
							>
						)[name].sightPage(wanted, given, texts),
					[partSightGlobal, rows, values, loose ?? []] as const
				);
				const picture = whole
					? page.screenshot({ path: shot, fullPage: true })
					: page.locator('#part').screenshot({ path: shot, timeout: 5000 });
				// A part that draws nothing has no picture; its rows already say so.
				await picture.catch(() => undefined);
				return sight;
			} finally {
				await context.close();
			}
		},
		close: () => browser.close()
	};
}
