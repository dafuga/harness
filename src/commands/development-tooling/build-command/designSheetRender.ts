// @harness-uid u_kw7hf3onif
import { writeFile } from 'node:fs/promises';
import type { Browser } from '@playwright/test';
import { escHtml } from './designSharedShellHtml';
import type { Rendered } from './designSelfCheck.types';

export const designSheetFileName = 'design-sheet.png';

function sheetTileHtml(shot: Rendered): string {
	const src = 'data:image/png;base64,' + shot.bytes.toString('base64');
	const label = `${shot.artboard} · ${shot.theme} (${shot.width}×${shot.height})`;
	return `<figure class="tile"><figcaption>${escHtml(label)}</figcaption><div class="frame"><img src="${src}" alt="${escHtml(label)}" /></div></figure>`;
}

function buildSheetHtml(title: string, made: Rendered[]): string {
	const order = ['Desktop', 'Tablet', 'Phone'];
	const rows = (['light', 'dark'] as const)
		.map((theme) => {
			const shots = order
				.map((board) => made.find((m) => m.artboard === board && m.theme === theme))
				.filter((m): m is Rendered => Boolean(m));
			if (!shots.length) return '';
			return `<section class="row">${shots.map(sheetTileHtml).join('')}</section>`;
		})
		.filter(Boolean)
		.join('');
	return `<!doctype html><html lang="en"><head><meta charset="utf-8"><style>
*{box-sizing:border-box}
body{margin:0;padding:24px;background:#f3f4f6;color:#0f172a;font:600 13px/1.4 system-ui,-apple-system,sans-serif}
h1{margin:0 0 16px;font-size:18px;letter-spacing:-0.01em}
.row{display:grid;grid-template-columns:2.1fr 1.3fr 0.9fr;gap:16px;margin-bottom:18px;align-items:start}
.tile{margin:0;background:#fff;border:1px solid #cbd5e1;border-radius:10px;padding:10px;box-shadow:0 1px 2px rgba(15,23,42,.05)}
figcaption{margin:0 0 8px;color:#334155;font-size:12px}
.frame{border:1px solid #e2e8f0;border-radius:6px;overflow:hidden;background:#0f172a}
img{display:block;width:100%;height:auto}
</style></head><body><h1>Design Sheet: ${escHtml(title)}</h1>${rows}</body></html>`;
}

/** Render a combined Desktop/Tablet/Phone light+dark contact sheet PNG for fast eye review. */
export async function renderDesignSheet(
	browser: Browser,
	title: string,
	made: Rendered[],
	outPath: string
): Promise<string | undefined> {
	if (!made.length) return undefined;
	const page = await browser.newPage({ viewport: { width: 1600, height: 960 } });
	try {
		await page.setContent(buildSheetHtml(title, made), { waitUntil: 'load' });
		await page.evaluate(() => Promise.all([...globalThis.document.images].map((i) => i.decode())));
		const png = await page.screenshot({ fullPage: true });
		await writeFile(outPath, png);
		return outPath;
	} finally {
		await page.close();
	}
}
