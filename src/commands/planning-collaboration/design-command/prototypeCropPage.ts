import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { Browser, Page } from '@playwright/test';
import { comparisonCss } from './prototypeComparisonMode';
import { waitForStableFrame } from './prototypeDriver';
import { VIEWPORT_DIMENSIONS } from './prototypeCaptureFlows';
import type { CropViewport, LoadedPrototypeSource } from './prototypeReferenceCrops.types';

export const FIXED_TIME = '2026-12-21T10:30:00Z';

const MIME: Record<string, string> = {
	'.png': 'image/png',
	'.jpg': 'image/jpeg',
	'.jpeg': 'image/jpeg',
	'.svg': 'image/svg+xml',
	'.css': 'text/css; charset=utf-8',
	'.js': 'text/javascript; charset=utf-8'
};

function mimeType(path: string): string {
	const hit = Object.entries(MIME).find(([ext]) => path.endsWith(ext));
	return hit ? hit[1] : 'application/octet-stream';
}

export async function openPrototypePage(
	browser: Browser,
	source: LoadedPrototypeSource,
	viewport: CropViewport
): Promise<Page> {
	const origin = 'https://prototype.local';
	const dim = VIEWPORT_DIMENSIONS[viewport];
	const context = await browser.newContext({
		viewport: { width: dim.width, height: dim.height },
		deviceScaleFactor: 1,
		timezoneId: 'UTC',
		locale: 'en-US',
		reducedMotion: 'reduce',
		colorScheme: 'dark',
		serviceWorkers: 'block'
	});
	const page = await context.newPage();
	await page.clock.setFixedTime(new Date(FIXED_TIME));
	await page.route('**/*', (route) => {
		const url = new URL(route.request().url());
		if (url.origin !== origin) return route.abort();
		if (url.pathname === '/' || url.pathname === '/index.html') {
			return route.fulfill({ contentType: 'text/html; charset=utf-8', body: source.html });
		}
		const rel = url.pathname.replace(/^\/+/, '');
		if (!rel || rel.includes('..')) return route.abort();
		const target = resolve(source.assetDir, rel);
		if (!target.startsWith(source.assetDir) || !existsSync(target)) return route.abort();
		return route.fulfill({ contentType: mimeType(target), body: readFileSync(target) });
	});
	await page.goto(origin + '/', { waitUntil: 'load', timeout: 30_000 });
	await page.addStyleTag({ content: comparisonCss });
	await waitForStableFrame(page);
	return page;
}
