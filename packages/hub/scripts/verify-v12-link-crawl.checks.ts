import type { BrowserContext, Page } from '@playwright/test';
import type { LazyImageRecord, V12CrawlFault } from './verify-v12-link-crawl.types';

const BAD_HREF_RE = /\/:[a-z0-9_]+|\/(?:undefined|null)(?:\/|$|\?)/i;

export function normalizeRoute(href: string, origin: string): string | null {
	try {
		const u = new URL(href, origin);
		if (u.origin !== origin) return null;
		if (u.pathname.startsWith('/api/') || /\.(?:png|webp|jpg|jpeg|svg|css|js|ico|woff2?)$/i.test(u.pathname)) {
			return null;
		}
		return u.pathname + u.search;
	} catch {
		return null;
	}
}

async function waitForLazyImage(page: Page, src: string, timeoutMs: number): Promise<boolean> {
	return page
		.evaluate(
			({ targetSrc, ms }) =>
				new Promise<boolean>((resolve) => {
					const img = Array.from(document.querySelectorAll('img')).find(
						(el) => (el.getAttribute('src') ?? '(no src)') === targetSrc && (!el.complete || el.naturalWidth === 0)
					);
					if (!img) return resolve(true);
					img.scrollIntoView({ block: 'center', inline: 'center' });
					if (img.complete && img.naturalWidth > 0) return resolve(true);
					const timer = setTimeout(() => resolve(img.complete && img.naturalWidth > 0), ms);
					const done = () => {
						clearTimeout(timer);
						resolve(img.complete && img.naturalWidth > 0);
					};
					img.addEventListener('load', done, { once: true });
					img.addEventListener('error', done, { once: true });
				}),
			{ targetSrc: src, ms: timeoutMs }
		)
		.catch(() => false);
}

export async function checkPageHealth(
	page: Page,
	url: string,
	faults: V12CrawlFault[],
	lazyImagesLoaded: LazyImageRecord[]
): Promise<{ textLen: number; isComingSoon: boolean; links: string[]; backHref: string | null }> {
	await page
		.waitForFunction(() => (document.body?.innerText ?? '').trim().length >= 12, undefined, { timeout: 2_000 })
		.catch(() => {});
	const info = await page.evaluate(() => {
		const text = (document.body?.innerText ?? '').trim();
		const imgs = Array.from(document.querySelectorAll('img')).filter((img) => {
			const cs = getComputedStyle(img);
			return cs.display !== 'none' && cs.visibility !== 'hidden';
		});
		const pendingImgs = imgs
			.map((img, idx) => ({ idx, complete: img.complete, naturalWidth: img.naturalWidth, src: img.getAttribute('src') ?? '(no src)' }))
			.filter((x) => !x.complete || x.naturalWidth === 0);
		const links = Array.from(document.querySelectorAll('a[href]')).map((a) => ({
			href: a.getAttribute('href') ?? '',
			text: (a.textContent ?? '').trim()
		}));
		const back = links.find((l) => /^←|^\s*back\b/i.test(l.text))?.href ?? null;
		return { textLen: text.length, isComingSoon: /\bcoming soon\b/i.test(text), pendingImgs, links, backHref: back };
	});
	if (info.textLen < 12) faults.push({ area: 'route', url, detail: `Rendered empty content after 2000ms (${info.textLen} chars)` });
	for (const pending of info.pendingImgs) {
		const started = Date.now();
		const loaded = await waitForLazyImage(page, pending.src, 5_000);
		const elapsedMs = Date.now() - started;
		if (!loaded) faults.push({ area: 'image', url, detail: `Broken image: ${pending.src} (did not load within ${elapsedMs}ms after scrollIntoView)` });
		else if (elapsedMs > 2_000) faults.push({ area: 'image', url, detail: `Slow image: ${pending.src} took ${elapsedMs}ms (>2000ms) after scrollIntoView` });
		else lazyImagesLoaded.push({ url, src: pending.src, elapsedMs });
	}
	for (const l of info.links) {
		if (BAD_HREF_RE.test(l.href)) faults.push({ area: 'href', url, detail: `Unresolved href "${l.href}" on "${l.text}"` });
	}
	return { textLen: info.textLen, isComingSoon: info.isComingSoon, links: info.links.map((l) => l.href), backHref: info.backHref };
}

export async function checkCosWidget(page: Page, url: string, faults: V12CrawlFault[]): Promise<boolean> {
	const trigger = page.locator('button:has-text("Chief"), button[aria-label*="Chief" i], [data-action*="chief" i]').first();
	if ((await trigger.count()) === 0) {
		faults.push({ area: 'cos-widget', url, detail: 'Chief of Staff launcher button not found' });
		return false;
	}
	await trigger.click();
	await page.waitForTimeout(100);
	const panel = page.locator('[role="dialog"], [data-part="ChiefOfStaffWidget"] textarea, aside[aria-label*="Chief" i]').first();
	if (!(await panel.isVisible().catch(() => false))) {
		faults.push({ area: 'cos-widget', url, detail: 'CoS widget did not open after clicking launcher' });
		return false;
	}
	const closeBtn = page
		.locator('[role="dialog"] button[aria-label*="Close" i], [role="dialog"] button:has-text("Close"), [role="dialog"] button:has-text("×"), button[aria-label*="Close Chief" i]')
		.first();
	if ((await closeBtn.count()) > 0 && (await closeBtn.isVisible().catch(() => false))) await closeBtn.click();
	else await page.keyboard.press('Escape');
	await page.waitForTimeout(100);
	if (await panel.isVisible().catch(() => false)) {
		faults.push({ area: 'cos-widget', url, detail: 'CoS widget stayed visible after close' });
		return false;
	}
	return true;
}

export async function checkBrowserBackAndShell(
	page: Page,
	origin: string,
	marker: string,
	navigateSpa: (route: string) => Promise<void>,
	faults: V12CrawlFault[]
): Promise<{ browserBackOk: boolean; shellReloads: number }> {
	const navLinks = await page.evaluate(() =>
		Array.from(document.querySelectorAll('nav a[href], aside a[href]'))
			.map((a) => a.getAttribute('href') ?? '')
			.filter((h) => h.startsWith('/') && !h.startsWith('/api'))
	);
	const distinctNav = [...new Set(navLinks)].slice(0, 3);
	let browserBackOk = true;
	let shellReloads = 0;
	if (distinctNav.length < 2) return { browserBackOk, shellReloads };
	await page.evaluate((m) => {
		(window as unknown as { __v12Marker?: string }).__v12Marker = m;
	}, marker);
	const visitedHist: string[] = [];
	for (const r of distinctNav) {
		await navigateSpa(r);
		visitedHist.push(normalizeRoute(page.url(), origin) ?? r);
	}
	await page.goBack({ waitUntil: 'load' }).catch(() => {});
	await page.waitForTimeout(60);
	const backUrl = normalizeRoute(page.url(), origin);
	if (backUrl !== visitedHist[visitedHist.length - 2]) {
		browserBackOk = false;
		faults.push({ area: 'browser-back', url: page.url(), detail: `Expected ${visitedHist[visitedHist.length - 2]}, got ${backUrl}` });
	}
	const stillMounted = await page.evaluate((m) => (window as unknown as { __v12Marker?: string }).__v12Marker === m, marker);
	if (!stillMounted) {
		shellReloads += 1;
		browserBackOk = false;
		faults.push({ area: 'shell-reload', url: page.url(), detail: 'Full page reload occurred during SPA nav/Back' });
	}
	return { browserBackOk, shellReloads };
}

export async function checkMiddleClickTab(
	ctx: BrowserContext,
	page: Page,
	origin: string,
	faults: V12CrawlFault[]
): Promise<{ middleClickOk: boolean; middleClickHeadingMs: number | null }> {
	const sampleLink = page.locator('main a[href^="/"], nav a[href^="/"]').first();
	if ((await sampleLink.count()) === 0) return { middleClickOk: true, middleClickHeadingMs: null };
	const sampleHref = (await sampleLink.getAttribute('href')) ?? '';
	const clickStart = Date.now();
	const [newTab] = await Promise.all([
		ctx.waitForEvent('page', { timeout: 5_000 }).catch(() => null),
		sampleLink.click({ button: 'middle' }).catch(() => {})
	]);
	if (!newTab) {
		faults.push({ area: 'middle-click', url: `${origin}${sampleHref}`, detail: 'Middle-click did not open a new tab' });
		return { middleClickOk: false, middleClickHeadingMs: null };
	}
	try {
		const headingLoaded = await newTab
			.waitForFunction(
				() => {
					const h = document.querySelector('h1, [role="heading"]');
					if (!h) return false;
					const cs = getComputedStyle(h);
					return cs.display !== 'none' && cs.visibility !== 'hidden' && (h.textContent ?? '').trim().length > 0;
				},
				undefined,
				{ timeout: 5_000 }
			)
			.then(() => true)
			.catch(() => false);
		const middleClickHeadingMs = Date.now() - clickStart;
		const check = await ctx.request.get(newTab.url()).catch(() => null);
		if (!check || check.status() !== 200 || !headingLoaded || middleClickHeadingMs > 2_000) {
			faults.push({
				area: 'middle-click',
				url: newTab.url(),
				detail: `Middle-click tab status=${check ? check.status() : 'ERR'} headingLoaded=${headingLoaded} elapsedMs=${middleClickHeadingMs}`
			});
			return { middleClickOk: false, middleClickHeadingMs };
		}
		return { middleClickOk: true, middleClickHeadingMs };
	} finally {
		await newTab.close().catch(() => {});
	}
}
