// Independent headless link crawl for frozen v12 local Hub package (Sample mode, 0 writes).
// Checks all routes, all 41 factory tiles, coming-soon pages, back links, CoS widget open/close, and browser Back.
// Usage: bun packages/hub/scripts/verify-v12-link-crawl.ts <baseUrl> [--min-factories=41]
import type { Page } from '@playwright/test';
import { loadChromium } from '../../../src/services/planning-collaboration/design-canvas-service/loadChromium';

export interface V12CrawlFault {
	area: string;
	url: string;
	detail: string;
}

export interface V12LinkCrawlReport {
	baseUrl: string;
	ok: boolean;
	routesVisited: number;
	factoryTilesVisited: number;
	comingSoonPages: string[];
	backLinksChecked: number;
	cosWidgetOk: boolean;
	browserBackOk: boolean;
	shellReloads: number;
	writeRequests: string[];
	faults: V12CrawlFault[];
}

const WRITE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);
const BAD_HREF_RE = /\/:[a-z0-9_]+|\/(?:undefined|null)(?:\/|$|\?)/i;

function normalizeRoute(href: string, origin: string): string | null {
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

async function checkPageHealth(page: Page, url: string, faults: V12CrawlFault[]): Promise<{
	textLen: number;
	isComingSoon: boolean;
	links: string[];
	backHref: string | null;
}> {
	await page.waitForTimeout(60);
	const info = await page.evaluate(() => {
		const text = (document.body?.innerText ?? '').trim();
		const imgs = Array.from(document.querySelectorAll('img')).filter((img) => {
			const cs = getComputedStyle(img);
			return cs.display !== 'none' && cs.visibility !== 'hidden';
		});
		const brokenImgs = imgs
			.filter((img) => !img.complete || img.naturalWidth === 0)
			.map((img) => img.getAttribute('src') ?? '(no src)');
		const links = Array.from(document.querySelectorAll('a[href]')).map((a) => ({
			href: a.getAttribute('href') ?? '',
			text: (a.textContent ?? '').trim()
		}));
		const back = links.find((l) => /^←|^\s*back\b/i.test(l.text))?.href ?? null;
		return {
			textLen: text.length,
			isComingSoon: /\bcoming soon\b/i.test(text),
			brokenImgs,
			links,
			backHref: back
		};
	});
	if (info.textLen < 12) faults.push({ area: 'route', url, detail: `Rendered empty content (${info.textLen} chars)` });
	for (const src of info.brokenImgs) faults.push({ area: 'image', url, detail: `Broken image: ${src}` });
	for (const l of info.links) {
		if (BAD_HREF_RE.test(l.href)) faults.push({ area: 'href', url, detail: `Unresolved href "${l.href}" on "${l.text}"` });
	}
	return {
		textLen: info.textLen,
		isComingSoon: info.isComingSoon,
		links: info.links.map((l) => l.href),
		backHref: info.backHref
	};
}

async function checkCosWidget(page: Page, url: string, faults: V12CrawlFault[]): Promise<boolean> {
	const trigger = page
		.locator('button:has-text("Chief"), button[aria-label*="Chief" i], [data-action*="chief" i]')
		.first();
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
	if ((await closeBtn.count()) > 0 && (await closeBtn.isVisible().catch(() => false))) {
		await closeBtn.click();
	} else {
		await page.keyboard.press('Escape');
	}
	await page.waitForTimeout(100);
	if (await panel.isVisible().catch(() => false)) {
		faults.push({ area: 'cos-widget', url, detail: 'CoS widget stayed visible after close' });
		return false;
	}
	return true;
}

export async function runV12LinkCrawl(
	baseUrl: string,
	options: { minFactories?: number; maxRoutes?: number } = {}
): Promise<V12LinkCrawlReport> {
	const cleanBase = baseUrl.replace(/\/+$/, '');
	const origin = new URL(cleanBase).origin;
	const minFactories = options.minFactories ?? 41;
	const maxRoutes = options.maxRoutes ?? 160;
	const faults: V12CrawlFault[] = [];
	const writeRequests: string[] = [];
	const comingSoonPages = new Set<string>();
	let shellReloads = 0;
	let backLinksChecked = 0;

	const chromium = await loadChromium(process.cwd());
	const browser = await chromium.launch({ chromiumSandbox: true });
	try {
		const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
		const page = await ctx.newPage();
		page.on('request', (req) => {
			if (WRITE_METHODS.has(req.method().toUpperCase())) {
				writeRequests.push(`${req.method().toUpperCase()} ${req.url()}`);
			}
		});
		page.on('pageerror', (err) => faults.push({ area: 'pageerror', url: page.url(), detail: err.message }));
		page.on('response', (res) => {
			if (res.status() >= 400 && res.url().startsWith(origin)) {
				faults.push({ area: 'http', url: res.url(), detail: `HTTP ${res.status()}` });
			}
		});

		const entryUrl = `${cleanBase}/preview`;
		const firstResp = await page.goto(entryUrl, { waitUntil: 'networkidle' }).catch(() => null);
		if (!firstResp || firstResp.status() >= 400) {
			await page.goto(`${cleanBase}/`, { waitUntil: 'networkidle' });
		}
		const marker = `v12-${Date.now()}`;
		await page.evaluate((m) => {
			(window as unknown as { __v12Marker?: string }).__v12Marker = m;
		}, marker);

		const visited = new Set<string>();
		const factoryTiles = new Set<string>();
		const queue: string[] = [normalizeRoute(page.url(), origin) ?? '/'];

		const navigateSpa = async (route: string) => {
			const clicked = await page.evaluate((target) => {
				const a = Array.from(document.querySelectorAll('a[href]')).find((el) => {
					const h = el.getAttribute('href') ?? '';
					return h === target || new URL(h, location.origin).pathname + new URL(h, location.origin).search === target;
				}) as HTMLAnchorElement | undefined;
				if (!a) return false;
				a.click();
				return true;
			}, route);
			if (clicked) {
				await page.waitForTimeout(80);
			} else {
				await page.goto(`${origin}${route}`, { waitUntil: 'networkidle' });
				await page.evaluate((m) => {
					(window as unknown as { __v12Marker?: string }).__v12Marker = m;
				}, marker);
			}
		};

		while (queue.length > 0 && visited.size < maxRoutes) {
			const route = queue.shift()!;
			if (visited.has(route)) continue;
			visited.add(route);
			if (visited.size > 1) await navigateSpa(route);

			const health = await checkPageHealth(page, `${origin}${route}`, faults);
			if (health.isComingSoon) comingSoonPages.add(route);
			if (/\/factories\/[^/?#]+/.test(route)) factoryTiles.add(route);

			for (const href of health.links) {
				const norm = normalizeRoute(href, origin);
				if (norm && !visited.has(norm) && !queue.includes(norm)) queue.push(norm);
			}

			if (health.backHref && backLinksChecked < 12) {
				const targetBack = normalizeRoute(health.backHref, origin);
				if (targetBack) {
					await navigateSpa(targetBack);
					const after = normalizeRoute(page.url(), origin);
					if (after !== targetBack) {
						faults.push({ area: 'back-link', url: `${origin}${route}`, detail: `Back link expected ${targetBack}, got ${after}` });
					} else {
						backLinksChecked += 1;
					}
					await navigateSpa(route);
				}
			}
		}

		if (factoryTiles.size < minFactories) {
			faults.push({
				area: 'factories',
				url: cleanBase,
				detail: `Visited ${factoryTiles.size} factory detail tiles, expected at least ${minFactories}`
			});
		}

		const cosWidgetOk = await checkCosWidget(page, page.url(), faults);

		// Browser Back/Forward check across in-app clicks with shell persistence
		const navLinks = await page.evaluate(() =>
			Array.from(document.querySelectorAll('nav a[href], aside a[href]'))
				.map((a) => a.getAttribute('href') ?? '')
				.filter((h) => h.startsWith('/') && !h.startsWith('/api'))
		);
		const distinctNav = [...new Set(navLinks)].slice(0, 3);
		let browserBackOk = true;
		if (distinctNav.length >= 2) {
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
		}

		if (writeRequests.length > 0) {
			faults.push({ area: 'writes', url: cleanBase, detail: `Unexpected write requests in sample mode: ${writeRequests.join(', ')}` });
		}

		return {
			baseUrl: cleanBase,
			ok: faults.length === 0,
			routesVisited: visited.size,
			factoryTilesVisited: factoryTiles.size,
			comingSoonPages: [...comingSoonPages],
			backLinksChecked,
			cosWidgetOk,
			browserBackOk,
			shellReloads,
			writeRequests,
			faults
		};
	} finally {
		await browser.close();
	}
}

if (import.meta.main) {
	const args = process.argv.slice(2);
	const baseUrl = args.find((a) => !a.startsWith('--'));
	const minArg = args.find((a) => a.startsWith('--min-factories='));
	const minFactories = minArg ? Number(minArg.split('=')[1]) : 41;
	if (!baseUrl) {
		console.error('Usage: bun packages/hub/scripts/verify-v12-link-crawl.ts <baseUrl> [--min-factories=41]');
		process.exit(2);
	}
	const report = await runV12LinkCrawl(baseUrl, { minFactories });
	console.log(JSON.stringify(report, null, 2));
	process.exit(report.ok ? 0 : 1);
}
