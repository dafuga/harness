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
	directGetChecked: number;
	lazyImagesLoaded: Array<{ url: string; src: string; elapsedMs: number }>;
	middleClickOk: boolean;
	middleClickHeadingMs: number | null;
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

async function checkPageHealth(
	page: Page,
	url: string,
	faults: V12CrawlFault[],
	lazyImagesLoaded: Array<{ url: string; src: string; elapsedMs: number }>
): Promise<{
	textLen: number;
	isComingSoon: boolean;
	links: string[];
	backHref: string | null;
}> {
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
		return {
			textLen: text.length,
			isComingSoon: /\bcoming soon\b/i.test(text),
			pendingImgs,
			links,
			backHref: back
		};
	});
	if (info.textLen < 12) faults.push({ area: 'route', url, detail: `Rendered empty content after 2000ms (${info.textLen} chars)` });

	// For any image not yet decoded, scroll it into view and wait up to 5s (real fault if >2000ms or never loads)
	for (const pending of info.pendingImgs) {
		const started = Date.now();
		const loaded = await page
			.evaluate(
				({ src, timeoutMs }) =>
					new Promise<boolean>((resolve) => {
						const img = Array.from(document.querySelectorAll('img')).find(
							(el) => (el.getAttribute('src') ?? '(no src)') === src && (!el.complete || el.naturalWidth === 0)
						);
						if (!img) return resolve(true);
						img.scrollIntoView({ block: 'center', inline: 'center' });
						if (img.complete && img.naturalWidth > 0) return resolve(true);
						const timer = setTimeout(() => resolve(img.complete && img.naturalWidth > 0), timeoutMs);
						const done = () => {
							clearTimeout(timer);
							resolve(img.complete && img.naturalWidth > 0);
						};
						img.addEventListener('load', done, { once: true });
						img.addEventListener('error', done, { once: true });
					}),
				{ src: pending.src, timeoutMs: 5_000 }
			)
			.catch(() => false);
		const elapsedMs = Date.now() - started;
		if (!loaded) {
			faults.push({ area: 'image', url, detail: `Broken image: ${pending.src} (did not load within ${elapsedMs}ms after scrollIntoView)` });
		} else if (elapsedMs > 2_000) {
			faults.push({ area: 'image', url, detail: `Slow image: ${pending.src} took ${elapsedMs}ms (>2000ms) after scrollIntoView` });
		} else {
			lazyImagesLoaded.push({ url, src: pending.src, elapsedMs });
		}
	}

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
	options: { minFactories?: number; maxRoutes?: number; localAuthMock?: boolean } = {}
): Promise<V12LinkCrawlReport> {
	const cleanBase = baseUrl.replace(/\/+$/, '');
	const origin = new URL(cleanBase).origin;
	if (options.localAuthMock) {
		const host = new URL(cleanBase).hostname;
		if (host !== '127.0.0.1' && host !== 'localhost') {
			throw new Error('--local-auth-mock is only allowed against 127.0.0.1 or localhost');
		}
	}
	const minFactories = options.minFactories ?? 41;
	const maxRoutes = options.maxRoutes ?? 200;
	const faults: V12CrawlFault[] = [];
	const writeRequests: string[] = [];
	const lazyImagesLoaded: Array<{ url: string; src: string; elapsedMs: number }> = [];
	const comingSoonPages = new Set<string>();
	let shellReloads = 0;
	let backLinksChecked = 0;

	const chromium = await loadChromium(process.cwd());
	const browser = await chromium.launch({ chromiumSandbox: true });
	try {
		const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
		if (options.localAuthMock) {
			await ctx.route('**/api/auth/status', (route) =>
				route.fulfill({
					status: 200,
					contentType: 'application/json',
					body: JSON.stringify({
						state: 'authenticated',
						actor: { id: 'actor-trial', name: 'Sam Example', email: 'sam@example.com' },
						googleClientId: 'trial-client-id'
					})
				})
			);
		}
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
		const firstResp = await page.goto(entryUrl, { waitUntil: 'load', timeout: 15_000 }).catch(() => null);
		if (!firstResp || firstResp.status() >= 400) {
			await page.goto(`${cleanBase}/`, { waitUntil: 'load', timeout: 15_000 });
		}
		await page.waitForTimeout(250);
		const marker = `v12-${Date.now()}`;
		await page.evaluate((m) => {
			(window as unknown as { __v12Marker?: string }).__v12Marker = m;
		}, marker);

		const visited = new Set<string>();
		const factoryTiles = new Set<string>();
		const directGetSources = new Map<string, string>();
		const queue: Array<{ route: string; from: string }> = [
			{ route: normalizeRoute(page.url(), origin) ?? '/preview', from: 'entry' }
		];

		const navigateSpa = async (route: string) => {
			const clicked = await page.evaluate((target) => {
				const a = Array.from(document.querySelectorAll('a[href]')).find((el) => {
					const h = el.getAttribute('href') ?? '';
					try {
						return h === target || new URL(h, location.origin).pathname + new URL(h, location.origin).search === target;
					} catch {
						return false;
					}
				}) as HTMLAnchorElement | undefined;
				if (!a) return false;
				a.click();
				return true;
			}, route);
			if (clicked) {
				await page.waitForTimeout(120);
			} else {
				await page.goto(`${origin}${route}`, { waitUntil: 'load', timeout: 15_000 });
				await page.waitForTimeout(150);
				await page.evaluate((m) => {
					(window as unknown as { __v12Marker?: string }).__v12Marker = m;
				}, marker);
			}
		};

		while (queue.length > 0 && visited.size < maxRoutes) {
			const item = queue.shift()!;
			const route = item.route;
			if (visited.has(route)) continue;
			visited.add(route);
			if (visited.size > 1) {
				try {
					await navigateSpa(route);
				} catch (err) {
					faults.push({
						area: 'navigation',
						url: `${origin}${route}`,
						detail: `Failed to navigate from ${item.from}: ${err instanceof Error ? err.message : String(err)}`
					});
					continue;
				}
			}

			const health = await checkPageHealth(page, `${origin}${route}`, faults, lazyImagesLoaded);
			if (health.isComingSoon) comingSoonPages.add(route);
			if (/\/factories\/[^/?#]+/.test(route)) factoryTiles.add(route);

			for (const href of health.links) {
				const norm = normalizeRoute(href, origin);
				if (norm) {
					if (!directGetSources.has(norm)) directGetSources.set(norm, route);
					if (!visited.has(norm) && !queue.some((q) => q.route === norm)) {
						queue.push({ route: norm, from: route });
					}
				}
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

		// Hard gate: direct GET on EVERY rendered same-origin href must return HTTP 200
		let directGetChecked = 0;
		for (const [hrefPath, sourceRoute] of directGetSources) {
			const res = await ctx.request.get(`${origin}${hrefPath}`).catch(() => null);
			directGetChecked += 1;
			if (!res || res.status() !== 200) {
				faults.push({
					area: 'direct-get',
					url: `${origin}${hrefPath}`,
					detail: `Direct GET returned HTTP ${res ? res.status() : 'ERR'} (linked from ${sourceRoute})`
				});
			}
		}

		// Middle-click sample: open an in-page link in a new tab and wait for visible heading (5s limit; >2s = fault)
		let middleClickOk = true;
		let middleClickHeadingMs: number | null = null;
		const sampleLink = page.locator('main a[href^="/"], nav a[href^="/"]').first();
		if ((await sampleLink.count()) > 0) {
			const sampleHref = (await sampleLink.getAttribute('href')) ?? '';
			const clickStart = Date.now();
			const [newTab] = await Promise.all([
				ctx.waitForEvent('page', { timeout: 5_000 }).catch(() => null),
				sampleLink.click({ button: 'middle' }).catch(() => {})
			]);
			if (!newTab) {
				middleClickOk = false;
				faults.push({ area: 'middle-click', url: `${origin}${sampleHref}`, detail: 'Middle-click did not open a new tab' });
			} else {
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
					middleClickHeadingMs = Date.now() - clickStart;
					const check = await ctx.request.get(newTab.url()).catch(() => null);
					if (!check || check.status() !== 200 || !headingLoaded || middleClickHeadingMs > 2_000) {
						middleClickOk = false;
						faults.push({
							area: 'middle-click',
							url: newTab.url(),
							detail: `Middle-click tab status=${check ? check.status() : 'ERR'} headingLoaded=${headingLoaded} elapsedMs=${middleClickHeadingMs}`
						});
					}
				} finally {
					await newTab.close().catch(() => {});
				}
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
			directGetChecked,
			lazyImagesLoaded,
			middleClickOk,
			middleClickHeadingMs,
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
	const localAuthMock = args.includes('--local-auth-mock');
	if (!baseUrl) {
		console.error('Usage: bun packages/hub/scripts/verify-v12-link-crawl.ts <baseUrl> [--min-factories=41] [--local-auth-mock]');
		process.exit(2);
	}
	const report = await runV12LinkCrawl(baseUrl, { minFactories, localAuthMock });
	console.log(JSON.stringify(report, null, 2));
	process.exit(report.ok ? 0 : 1);
}
