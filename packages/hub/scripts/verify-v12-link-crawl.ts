// Independent headless link crawl for frozen v12 local Hub package (Sample mode, 0 writes).
// Checks all routes, all 41 factory tiles, coming-soon pages, back links, CoS widget open/close, and browser Back.
// Usage: bun packages/hub/scripts/verify-v12-link-crawl.ts <baseUrl> [--min-factories=41]
import type { Page } from '@playwright/test';
import { loadChromium } from '../../../src/services/planning-collaboration/design-canvas-service/loadChromium';
import {
	checkBrowserBackAndShell,
	checkCosWidget,
	checkMiddleClickTab,
	checkPageHealth,
	normalizeRoute
} from './verify-v12-link-crawl.checks';
import type {
	LazyImageRecord,
	V12CrawlFault,
	V12CrawlOptions,
	V12LinkCrawlReport
} from './verify-v12-link-crawl.types';

export type { V12CrawlFault, V12LinkCrawlReport };

const WRITE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function makeSpaNavigator(page: Page, origin: string, marker: string) {
	return async (route: string) => {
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
}

export async function runV12LinkCrawl(baseUrl: string, options: V12CrawlOptions = {}): Promise<V12LinkCrawlReport> {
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
	const lazyImagesLoaded: LazyImageRecord[] = [];
	const comingSoonPages = new Set<string>();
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
			if (WRITE_METHODS.has(req.method().toUpperCase())) writeRequests.push(`${req.method().toUpperCase()} ${req.url()}`);
		});
		page.on('pageerror', (err) => faults.push({ area: 'pageerror', url: page.url(), detail: err.message }));
		page.on('response', (res) => {
			if (res.status() >= 400 && res.url().startsWith(origin)) faults.push({ area: 'http', url: res.url(), detail: `HTTP ${res.status()}` });
		});

		const firstResp = await page.goto(`${cleanBase}/preview`, { waitUntil: 'load', timeout: 15_000 }).catch(() => null);
		if (!firstResp || firstResp.status() >= 400) await page.goto(`${cleanBase}/`, { waitUntil: 'load', timeout: 15_000 });
		await page.waitForTimeout(250);
		const marker = `v12-${Date.now()}`;
		await page.evaluate((m) => {
			(window as unknown as { __v12Marker?: string }).__v12Marker = m;
		}, marker);
		const navigateSpa = makeSpaNavigator(page, origin, marker);

		const visited = new Set<string>();
		const factoryTiles = new Set<string>();
		const directGetSources = new Map<string, string>();
		const queue: Array<{ route: string; from: string }> = [{ route: normalizeRoute(page.url(), origin) ?? '/preview', from: 'entry' }];

		while (queue.length > 0 && visited.size < maxRoutes) {
			const item = queue.shift()!;
			if (visited.has(item.route)) continue;
			visited.add(item.route);
			if (visited.size > 1) {
				try {
					await navigateSpa(item.route);
				} catch (err) {
					faults.push({ area: 'navigation', url: `${origin}${item.route}`, detail: `Failed to navigate from ${item.from}: ${err instanceof Error ? err.message : String(err)}` });
					continue;
				}
			}
			const health = await checkPageHealth(page, `${origin}${item.route}`, faults, lazyImagesLoaded);
			if (health.isComingSoon) comingSoonPages.add(item.route);
			if (/\/factories\/[^/?#]+/.test(item.route)) factoryTiles.add(item.route);
			for (const href of health.links) {
				const norm = normalizeRoute(href, origin);
				if (!norm) continue;
				if (!directGetSources.has(norm)) directGetSources.set(norm, item.route);
				if (!visited.has(norm) && !queue.some((q) => q.route === norm)) queue.push({ route: norm, from: item.route });
			}
			if (health.backHref && backLinksChecked < 12) {
				const targetBack = normalizeRoute(health.backHref, origin);
				if (targetBack) {
					await navigateSpa(targetBack);
					const after = normalizeRoute(page.url(), origin);
					if (after !== targetBack) faults.push({ area: 'back-link', url: `${origin}${item.route}`, detail: `Back link expected ${targetBack}, got ${after}` });
					else backLinksChecked += 1;
					await navigateSpa(item.route);
				}
			}
		}

		if (factoryTiles.size < minFactories) {
			faults.push({ area: 'factories', url: cleanBase, detail: `Visited ${factoryTiles.size} factory detail tiles, expected at least ${minFactories}` });
		}
		const cosWidgetOk = await checkCosWidget(page, page.url(), faults);
		const { browserBackOk, shellReloads } = await checkBrowserBackAndShell(page, origin, marker, navigateSpa, faults);
		let directGetChecked = 0;
		for (const [hrefPath, sourceRoute] of directGetSources) {
			const res = await ctx.request.get(`${origin}${hrefPath}`).catch(() => null);
			directGetChecked += 1;
			if (!res || res.status() !== 200) {
				faults.push({ area: 'direct-get', url: `${origin}${hrefPath}`, detail: `Direct GET returned HTTP ${res ? res.status() : 'ERR'} (linked from ${sourceRoute})` });
			}
		}
		const { middleClickOk, middleClickHeadingMs } = await checkMiddleClickTab(ctx, page, origin, faults);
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
