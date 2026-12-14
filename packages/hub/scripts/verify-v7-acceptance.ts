import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { chromium, type BrowserContext, type Page } from '@playwright/test';
import {
	checkApi500ErrorState,
	checkDisabledButtonsHaveReason,
	checkSampleDataBanner,
	normalizeBaseUrl,
	parseDeployDoc,
	type AcceptanceFailure,
	type DeployPageSpec,
	type VisibleButtonAudit
} from './verify-v7-acceptance.helpers';

const VIEWPORTS = [
	{ name: 'desktop', width: 1440, height: 900 },
	{ name: 'tablet', width: 768, height: 1024 },
	{ name: 'phone', width: 390, height: 844 }
] as const;

const CHROME_OVERLAP_VIEWPORTS = [
	{ name: 'desktop', width: 1440, height: 900 },
	{ name: 'tablet', width: 768, height: 1024 },
	{ name: 'phone-390', width: 390, height: 844 },
	{ name: 'phone-360', width: 360, height: 800 },
	{ name: 'phone-320', width: 320, height: 640 }
] as const;

async function checkChromeClickableOverlap(
	page: Page,
	route: string,
	vp: { name: string; width: number; height: number }
): Promise<AcceptanceFailure[]> {
	await page.setViewportSize({ width: vp.width, height: vp.height });
	await page.waitForTimeout(80);
	const overlaps = await page.evaluate(() => {
		const selector = [
			'header.topbar a[href]',
			'header.topbar button',
			'header.topbar [role="button"]',
			'.v7-topbar-feedback button',
			'.v7-topbar-feedback a[href]',
			'.v7-topbar-feedback [role="button"]',
			'nav.tabbar a[href]',
			'nav.tabbar button',
			'nav.tabbar [role="button"]',
			'#chief-btn',
			'button.chief-btn'
		].join(', ');
		const seen = new Set<Element>();
		const items: Array<{ el: Element; label: string; rect: DOMRect }> = [];
		for (const el of document.querySelectorAll(selector)) {
			if (seen.has(el)) continue;
			seen.add(el);
			const cs = getComputedStyle(el);
			if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) <= 0) continue;
			const rect = el.getBoundingClientRect();
			if (rect.width < 4 || rect.height < 4) continue;
			const label =
				(el.getAttribute('aria-label') || el.textContent || el.id || el.tagName)
					.replace(/\s+/g, ' ')
					.trim()
					.slice(0, 32);
			items.push({ el, label, rect });
		}
		const hits: string[] = [];
		for (let i = 0; i < items.length; i += 1) {
			for (let j = i + 1; j < items.length; j += 1) {
				const a = items[i]!;
				const b = items[j]!;
				if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
				const ox = Math.min(a.rect.right, b.rect.right) - Math.max(a.rect.left, b.rect.left);
				const oy = Math.min(a.rect.bottom, b.rect.bottom) - Math.max(a.rect.top, b.rect.top);
				if (ox >= 2 && oy >= 2) {
					hits.push(
						`"${a.label}" [${Math.round(a.rect.left)}..${Math.round(a.rect.right)}] overlaps "${b.label}" [${Math.round(b.rect.left)}..${Math.round(b.rect.right)}] by ${Math.round(ox)}x${Math.round(oy)}px`
					);
				}
			}
		}
		return hits;
	});
	return overlaps.map((detail) => ({
		check: 'chrome-clickable-overlap',
		route,
		viewport: `${vp.name}(${vp.width}x${vp.height})`,
		owner: 'hub-neon-builder',
		detail
	}));
}

async function waitForPageImages(page: Page): Promise<void> {
	await page.evaluate(async () => {
		const imgs = Array.from(document.querySelectorAll('img'));
		for (const img of imgs) {
			if (img.loading === 'lazy') img.loading = 'eager';
		}
		await Promise.all(
			imgs.map((img) =>
				img.complete
					? img.decode?.().catch(() => undefined)
					: new Promise<void>((resolve) => {
							const done = () => resolve();
							img.addEventListener('load', done, { once: true });
							img.addEventListener('error', done, { once: true });
							setTimeout(done, 2500);
						})
			)
		);
	});
}

interface CliArgs {
	baseUrl: string;
	deployDoc: string;
	picturesDir?: string;
	storageState?: string;
	cookieEnv?: string;
	localAuthMock: boolean;
	json: boolean;
}

function parseArgs(argv: string[]): CliArgs {
	let baseUrl = '';
	let deployDoc = resolve(process.cwd(), 'output/v7-trial/DEPLOY.md');
	let picturesDir: string | undefined;
	let storageState: string | undefined;
	let cookieEnv: string | undefined;
	let localAuthMock = false;
	let json = false;
	for (let i = 0; i < argv.length; i += 1) {
		const arg = argv[i];
		if (arg === '--deploy-doc' && argv[i + 1]) deployDoc = resolve(process.cwd(), argv[++i]);
		else if (arg === '--pictures-dir' && argv[i + 1]) picturesDir = resolve(process.cwd(), argv[++i]);
		else if (arg === '--storage-state' && argv[i + 1]) storageState = resolve(process.cwd(), argv[++i]);
		else if (arg === '--cookie-env' && argv[i + 1]) cookieEnv = argv[++i];
		else if (arg === '--local-auth-mock') localAuthMock = true;
		else if (arg === '--json') json = true;
		else if (!arg.startsWith('-') && !baseUrl) baseUrl = arg;
	}
	if (!baseUrl) {
		throw new Error(
			'Usage: bun run packages/hub/scripts/verify-v7-acceptance.ts <baseUrl> [--deploy-doc <DEPLOY.md>] [--pictures-dir <dir>] [--storage-state <file>] [--cookie-env <ENV_VAR>] [--local-auth-mock] [--json]'
		);
	}
	const normalized = normalizeBaseUrl(baseUrl);
	if (localAuthMock) {
		const host = new URL(normalized).hostname;
		if (host !== '127.0.0.1' && host !== 'localhost') {
			throw new Error('--local-auth-mock is only allowed against 127.0.0.1 or localhost');
		}
	}
	return { baseUrl: normalized, deployDoc, picturesDir, storageState, cookieEnv, localAuthMock, json };
}

async function checkSignedOut401(baseUrl: string): Promise<AcceptanceFailure[]> {
	const failures: AcceptanceFailure[] = [];
	for (const apiPath of ['/api/projects/harness', '/api/tasks']) {
		try {
			const res = await fetch(`${baseUrl}${apiPath}`, { redirect: 'manual' });
			if (res.status !== 401) {
				failures.push({
					check: 'signed-out-401',
					route: apiPath,
					owner: 'hub-neon-builder',
					detail: `Expected HTTP 401 when signed out on ${apiPath}, got ${res.status}`
				});
			}
		} catch (error) {
			failures.push({
				check: 'signed-out-401',
				route: apiPath,
				owner: 'hub-neon-builder',
				detail: `Signed-out request failed: ${error instanceof Error ? error.message : String(error)}`
			});
		}
	}
	return failures;
}

async function stampNavigationSentinels(page: Page): Promise<string> {
	const token = `v7-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
	await page.evaluate((tok) => {
		(window as unknown as Record<string, unknown>).__v7NavToken = tok;
		const shell = document.querySelector('[data-part="HubPagesShell"], .shell');
		shell?.setAttribute('data-v7-shell-token', tok);
	}, token);
	return token;
}

async function verifySentinels(page: Page, token: string): Promise<{ sameDoc: boolean; shellKept: boolean }> {
	return page.evaluate((tok) => {
		const sameDoc = (window as unknown as Record<string, unknown>).__v7NavToken === tok;
		const shellKept = Boolean(document.querySelector(`[data-v7-shell-token="${tok}"]`));
		return { sameDoc, shellKept };
	}, token);
}

async function checkViewportLayoutAndButtons(
	page: Page,
	route: string,
	vp: (typeof VIEWPORTS)[number]
): Promise<AcceptanceFailure[]> {
	const failures: AcceptanceFailure[] = [];
	await page.setViewportSize({ width: vp.width, height: vp.height });
	await page.waitForTimeout(150);
	const audit = await page.evaluate(() => {
		const vis = (el: Element) => {
			const r = el.getBoundingClientRect();
			return el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && r.width > 0 && r.height > 0;
		};
		const txt = (el: Element) => ((el as HTMLElement).innerText ?? el.textContent ?? '').replace(/\s+/g, ' ').trim();
		const scrollOverflow = document.documentElement.scrollWidth > window.innerWidth + 1;
		const clipped: string[] = [];
		const narrowText: string[] = [];
		const overlappingText: string[] = [];
		const rawIso: string[] = [];
		const pageRoot = document.querySelector('[data-v7-page]');
		const isPaintedNotSrOnly = (el: Element) => {
			const cs = getComputedStyle(el);
			if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) <= 0) return false;
			const isClip = cs.overflowX === 'hidden' || cs.overflowX === 'clip';
			if (cs.position === 'absolute' && el.clientWidth <= 1 && el.clientHeight <= 1 && isClip) return false;
			return true;
		};
		const paintedGlyphRects = (el: Element): DOMRect[] => {
			const rects: DOMRect[] = [];
			for (const node of Array.from(el.childNodes)) {
				if (node.nodeType !== Node.TEXT_NODE || !(node.textContent ?? '').trim()) continue;
				const range = document.createRange();
				range.selectNodeContents(node);
				for (const r of Array.from(range.getClientRects())) {
					if (r.width > 0 && r.height > 0) rects.push(r);
				}
			}
			return rects;
		};
		if (pageRoot) {
			const isoMatches = (txt(pageRoot).match(/\b\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z\b/g) ?? []);
			for (const iso of isoMatches.slice(0, 3)) rawIso.push(iso);
			// Range glyph overlap check (from 97274e52dd9)
			const paintedEntries: Array<{ el: Element; text: string; rects: DOMRect[] }> = [];
			for (const el of Array.from(
				pageRoot.querySelectorAll('h1,h2,h3,h4,p,span,a,button,strong,small,label,time,li,dt,dd,td,th,code,em')
			)) {
				if (!isPaintedNotSrOnly(el)) continue;
				const t = txt(el);
				if (!t) continue;
				const rects = paintedGlyphRects(el);
				if (!rects.length) continue;
				paintedEntries.push({ el, text: t, rects });
			}
			for (let i = 0; i < paintedEntries.length && overlappingText.length < 3; i += 1) {
				const a = paintedEntries[i];
				for (let j = i + 1; j < paintedEntries.length && overlappingText.length < 3; j += 1) {
					const b = paintedEntries[j];
					if (a.el.contains(b.el) || b.el.contains(a.el)) continue;
					let hit = false;
					for (const ar of a.rects) {
						for (const br of b.rects) {
							const ow = Math.min(ar.right, br.right) - Math.max(ar.left, br.left);
							const oh = Math.min(ar.bottom, br.bottom) - Math.max(ar.top, br.top);
							if (ow > 2 && oh > 2) {
								hit = true;
								break;
							}
						}
						if (hit) break;
					}
					if (hit) overlappingText.push(`"${a.text.slice(0, 24)}" overlaps "${b.text.slice(0, 24)}"`);
				}
			}
			// Range glyph narrow vertical text + clipping check (from 97274e52dd9)
			for (const el of Array.from(
				pageRoot.querySelectorAll('p,span,dd,dt,td,strong,em,code,small,time,a,div,li')
			)) {
				if (el.children.length > 0 || !isPaintedNotSrOnly(el)) continue;
				const t = txt(el);
				if (t.length < 4) continue;
				const rects = paintedGlyphRects(el);
				if (!rects.length) continue;
				const cs = getComputedStyle(el);
				const r = el.getBoundingClientRect();
				const fontSize = parseFloat(cs.fontSize) || 14;
				const lineTops: number[] = [];
				let maxLineW = 0;
				let minLeft = Infinity;
				let maxRight = -Infinity;
				for (const gr of rects) {
					if (gr.width > maxLineW) maxLineW = gr.width;
					if (gr.left < minLeft) minLeft = gr.left;
					if (gr.right > maxRight) maxRight = gr.right;
					if (!lineTops.some((top) => Math.abs(top - gr.top) < fontSize * 0.5)) lineTops.push(gr.top);
				}
				const lines = Math.max(1, lineTops.length);
				const effectiveWidth = r.width > 2 ? Math.min(r.width, Math.max(maxLineW, maxRight - minLeft)) : maxLineW;
				const longestWord = t.split(/\s+/).reduce((m, w) => Math.max(m, w.length), 0);
				const zeroWidthBox = r.width <= 2 && lines >= 2;
				const tooNarrowForFourChars = effectiveWidth < fontSize * 2.4 && lines >= 2;
				const wordBrokenOverThreeLines =
					lines >= 3 && longestWord >= 6 && effectiveWidth < Math.min(longestWord, 8) * fontSize * 0.55;
				if (zeroWidthBox || tooNarrowForFourChars || wordBrokenOverThreeLines) {
					narrowText.push(`"${t.slice(0, 20)}" (${Math.round(r.width <= 2 ? r.width : effectiveWidth)}px, ${lines}L)`);
				}
				if ((cs.overflowX === 'hidden' || cs.overflowX === 'clip') && maxRight > r.right + 2) {
					clipped.push(`${t.slice(0, 32)} (${Math.round(maxRight - minLeft)}>${Math.round(r.width)})`);
				}
			}
		}
		let titleGapPx: number | null = null;
		if (pageRoot) {
			const head = pageRoot.querySelector('[data-part="PageHeading"], header, h1');
			const content = pageRoot.querySelector('ul, ol, article, [data-part$="Card"], .grid, .list, .cards, .card');
			if (head && content && vis(head) && vis(content) && !head.contains(content)) {
				const hr = head.getBoundingClientRect();
				const cr = content.getBoundingClientRect();
				if (cr.top >= hr.bottom - 4) titleGapPx = Math.round(cr.top - hr.bottom);
			}
		}
		for (const el of Array.from(document.querySelectorAll('span,p,h1,h2,h3,h4,a,button,div,li')).filter(vis)) {
			const cs = getComputedStyle(el);
			const t = txt(el);
			const isClipped = cs.overflowX === 'hidden' || cs.overflowX === 'clip';
			const isSrOnly = cs.position === 'absolute' && el.clientWidth <= 1 && el.clientHeight <= 1 && isClipped;
			if (!isSrOnly && t && isClipped && el.scrollWidth > el.clientWidth + 2) {
				clipped.push(`${t.slice(0, 32)} (${Math.round(el.scrollWidth)}>${Math.round(el.clientWidth)})`);
			}
		}
		const buttons: VisibleButtonAudit[] = Array.from(document.querySelectorAll('button'))
			.filter(vis)
			.map((el) => {
				const describedId = el.getAttribute('aria-describedby') ?? '';
				const describedText = describedId ? txt(document.getElementById(describedId) ?? el) : '';
				const reason = (el.getAttribute('title') ?? el.getAttribute('aria-label') ?? el.getAttribute('data-disabled-reason') ?? describedText).trim();
				return { text: txt(el), id: el.id, disabled: (el as HTMLButtonElement).disabled, reason };
			});
		return {
			scrollOverflow,
			scrollWidth: document.documentElement.scrollWidth,
			innerWidth: window.innerWidth,
			clipped: clipped.slice(0, 4),
			narrowText: narrowText.slice(0, 4),
			overlappingText: overlappingText.slice(0, 3),
			rawIso,
			titleGapPx,
			buttons
		};
	});
	const label = `${vp.name}(${vp.width}x${vp.height})`;
	if (audit.scrollOverflow) {
		failures.push({
			check: 'no-horizontal-scroll',
			route,
			viewport: label,
			owner: 'hub-neon-code',
			detail: `Horizontal scroll detected (${audit.scrollWidth}px > ${audit.innerWidth}px)`
		});
	}
	if (audit.clipped.length) {
		failures.push({
			check: 'no-cutoff-content',
			route,
			viewport: label,
			owner: 'hub-neon-code',
			detail: `Cut-off text: ${audit.clipped.join(', ')}`
		});
	}
	if (audit.narrowText.length) {
		failures.push({
			check: 'no-narrow-vertical-text',
			route,
			viewport: label,
			owner: 'hub-neon-code',
			detail: `Narrow vertical text wrap: ${audit.narrowText.join(', ')}`
		});
	}
	if (audit.overlappingText.length) {
		failures.push({
			check: 'no-overlapping-text',
			route,
			viewport: label,
			owner: 'hub-neon-code',
			detail: `Overlapping painted text: ${audit.overlappingText.join(', ')}`
		});
	}
	if (audit.rawIso.length) {
		failures.push({
			check: 'no-raw-iso-timestamp',
			route,
			viewport: label,
			owner: 'hub-neon-code',
			detail: `Raw ISO timestamp rendered: ${audit.rawIso.join(', ')}`
		});
	}
	if (audit.titleGapPx !== null && audit.titleGapPx < 8) {
		failures.push({
			check: 'title-content-gap',
			route,
			viewport: label,
			owner: 'hub-neon-code',
			detail: `Title touches content below (gap=${audit.titleGapPx}px < 8px)`
		});
	}
	failures.push(...checkDisabledButtonsHaveReason(route, label, audit.buttons));
	return failures;
}

async function checkClientNavAndHistory(page: Page, baseUrl: string): Promise<AcceptanceFailure[]> {
	const failures: AcceptanceFailure[] = [];
	await page.setViewportSize({ width: 1440, height: 900 });
	await page.goto(`${baseUrl}/preview/tasks`, { waitUntil: 'domcontentloaded', timeout: 15000 });
	await page.waitForTimeout(400);
	const token = await stampNavigationSentinels(page);
	const sidebarLinks = await page.locator('nav.sidebar a[href]').evaluateAll((els) =>
		els.map((el) => ({ href: el.getAttribute('href') ?? '', text: (el.textContent ?? '').trim() }))
	);
	const visited: string[] = [];
	for (const link of sidebarLinks) {
		if (!link.href) continue;
		await page.locator(`nav.sidebar a[href="${link.href}"]`).first().click();
		await page.waitForTimeout(200);
		const state = await verifySentinels(page, token);
		const currentPath = new URL(page.url()).pathname;
		visited.push(currentPath);
		if (!currentPath.endsWith(link.href.replace(/^\/preview/, '')) && currentPath !== link.href) {
			failures.push({
				check: 'sidebar-nav',
				route: link.href,
				owner: 'hub-neon-builder',
				detail: `Sidebar link "${link.text}" (${link.href}) navigated to ${currentPath}`
			});
		}
		if (!state.sameDoc || !state.shellKept) {
			failures.push({
				check: 'no-full-reload-shell-mounted',
				route: link.href,
				owner: 'hub-neon-builder',
				detail: `Sidebar link "${link.text}" caused ${!state.sameDoc ? 'full reload' : 'shell unmount'}`
			});
		}
	}
	if (visited.length >= 2) {
		const last = visited[visited.length - 1];
		const prev = visited[visited.length - 2];
		await page.goBack();
		await page.waitForTimeout(200);
		const backPath = new URL(page.url()).pathname;
		const backSentinels = await verifySentinels(page, token);
		if (backPath !== prev || !backSentinels.sameDoc || !backSentinels.shellKept) {
			failures.push({
				check: 'history-back',
				route: prev,
				owner: 'hub-neon-builder',
				detail: `Back expected ${prev}, got ${backPath} (sameDoc=${backSentinels.sameDoc}, shell=${backSentinels.shellKept})`
			});
		}
		await page.goForward();
		await page.waitForTimeout(200);
		const fwdPath = new URL(page.url()).pathname;
		const fwdSentinels = await verifySentinels(page, token);
		if (fwdPath !== last || !fwdSentinels.sameDoc || !fwdSentinels.shellKept) {
			failures.push({
				check: 'history-forward',
				route: last,
				owner: 'hub-neon-builder',
				detail: `Forward expected ${last}, got ${fwdPath} (sameDoc=${fwdSentinels.sameDoc}, shell=${fwdSentinels.shellKept})`
			});
		}
	}
	// Phone tabbar + More drawer navigation
	await page.setViewportSize({ width: 390, height: 844 });
	await page.waitForTimeout(150);
	const phoneToken = await stampNavigationSentinels(page);
	const tabLinks = await page.locator('nav.tabbar a[href]').evaluateAll((els) =>
		els.map((el) => ({ href: el.getAttribute('href') ?? '', text: (el.textContent ?? '').trim() }))
	);
	if (tabLinks.length < 4) {
		failures.push({
			check: 'phone-tabbar',
			route: new URL(page.url()).pathname,
			viewport: 'phone(390x844)',
			owner: 'hub-neon-builder',
			detail: `Expected >= 4 phone tab links (Home, Tasks, Reminders, Agents), found ${tabLinks.length}`
		});
	}
	for (const link of tabLinks) {
		await page.locator(`nav.tabbar a[href="${link.href}"]`).first().click();
		await page.waitForTimeout(150);
		const state = await verifySentinels(page, phoneToken);
		if (!state.sameDoc || !state.shellKept) {
			failures.push({
				check: 'phone-tabbar-nav',
				route: link.href,
				viewport: 'phone(390x844)',
				owner: 'hub-neon-builder',
				detail: `Phone tab "${link.text}" caused reload or shell unmount`
			});
		}
	}
	const moreBtn = page.locator('#nav-more, nav.tabbar button:has-text("More")').first();
	if (await moreBtn.isVisible()) {
		await moreBtn.click();
		await page.waitForTimeout(150);
		const visibleMenus = await page
			.locator('nav.more-menu, [aria-label="More pages"], [data-v7-more-menu], [data-v7-account-menu]')
			.evaluateAll((els) =>
				els.filter((el) => {
					const r = el.getBoundingClientRect();
					return el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && r.width > 0 && r.height > 0;
				}).length
			);
		if (visibleMenus > 1) {
			failures.push({
				check: 'only-one-menu-open',
				route: new URL(page.url()).pathname,
				viewport: 'phone(390x844)',
				owner: 'hub-neon-builder',
				detail: `Clicking More opened ${visibleMenus} menus simultaneously (expected at most 1)`
			});
		}
		const moreLinks = await page.locator('nav.more-menu a[href], [aria-label="More pages"] a[href]').count();
		if (moreLinks < 5) {
			failures.push({
				check: 'phone-more-menu',
				route: new URL(page.url()).pathname,
				viewport: 'phone(390x844)',
				owner: 'hub-neon-builder',
				detail: `Clicking More opened only ${moreLinks} links (expected 5: Projects, Scheduled, Plans, Settings, Vault)`
			});
		}
	} else {
		failures.push({
			check: 'phone-more-menu',
			route: new URL(page.url()).pathname,
			viewport: 'phone(390x844)',
			owner: 'hub-neon-builder',
			detail: 'Phone More button is not visible'
		});
	}
	return failures;
}

async function renderContactSheets(
	context: BrowserContext,
	picturesDir: string,
	shotsByWidth: Map<number, Array<{ label: string; file: string }>>,
	releaseTitle = 'Hub v8'
): Promise<string[]> {
	const sheets: string[] = [];
	const page = await context.newPage();
	try {
		for (const [width, items] of shotsByWidth.entries()) {
			if (!items.length) continue;
			const cols = width <= 390 ? 4 : 3;
			const tileW = width <= 390 ? 280 : 440;
			const tilesHtml = items
				.map(({ label, file }) => {
					const b64 = readFileSync(file).toString('base64');
					return `<figure style="margin:0;background:#fff;border:1px solid #d5d0c0;border-radius:10px;overflow:hidden;display:flex;flex-direction:column"><figcaption style="padding:8px 10px;font:600 13px/1.2 system-ui,sans-serif;background:#f7f4eb;border-bottom:1px solid #e3decb;color:#162432">${label}</figcaption><img src="data:image/png;base64,${b64}" style="width:100%;height:auto;display:block"/></figure>`;
				})
				.join('');
			const sheetW = cols * tileW + (cols + 1) * 16;
			await page.setViewportSize({ width: sheetW, height: 900 });
			await page.setContent(
				`<!doctype html><html><body style="margin:0;padding:16px;background:#ece7d8;font-family:system-ui,sans-serif"><h1 style="margin:0 0 12px;font-size:18px;color:#162432">${releaseTitle} Assembled Contact Sheet — ${width}px (${items.length} views)</h1><div style="display:grid;grid-template-columns:repeat(${cols},${tileW}px);gap:16px;align-items:start">${tilesHtml}</div></body></html>`,
				{ waitUntil: 'load' }
			);
			const outPath = join(picturesDir, `contact-sheet-${width}.png`);
			await page.screenshot({ path: outPath, fullPage: true, animations: 'disabled' });
			sheets.push(outPath);
		}
	} finally {
		await page.close();
	}
	return sheets;
}

async function checkOverlayClearance(
	page: Page,
	route: string,
	vp: (typeof VIEWPORTS)[number]
): Promise<AcceptanceFailure[]> {
	const failures: AcceptanceFailure[] = [];
	const hits = await page.evaluate(() => {
		const vis = (el: Element | null) => {
			if (!el) return false;
			const r = el.getBoundingClientRect();
			return el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && r.width > 0 && r.height > 0;
		};
		const overlaps = (a: DOMRect, b: DOMRect) =>
			Math.min(a.right, b.right) - Math.max(a.left, b.left) > 4 &&
			Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 4;
		const out: Array<{ check: string; detail: string }> = [];
		const banner = document.querySelector('[data-sample-banner="true"]');
		if (vis(banner)) {
			const br = banner!.getBoundingClientRect();
			for (const target of Array.from(document.querySelectorAll('main h1, main button, main a'))) {
				if (!vis(target) || banner!.contains(target)) continue;
				if (overlaps(br, target.getBoundingClientRect())) {
					out.push({
						check: 'sample-banner-clearance',
						detail: `Sample data banner overlaps "${(target.textContent ?? '').trim().slice(0, 30)}"`
					});
					break;
				}
			}
		}
		const content = document.querySelector('main.content') as HTMLElement | null;
		if (content) content.scrollTop = content.scrollHeight;
		window.scrollTo(0, document.body.scrollHeight);
		const chief = document.querySelector('#chief-btn');
		if (vis(chief)) {
			const cr = chief!.getBoundingClientRect();
			for (const btn of Array.from(document.querySelectorAll('article button, .hx-card button, .ny-tile button, main button'))) {
				if (!vis(btn) || btn === chief || chief!.contains(btn)) continue;
				if (overlaps(cr, btn.getBoundingClientRect())) {
					out.push({
						check: 'chief-button-clearance',
						detail: `Chief button overlaps card/page button "${(btn.textContent ?? '').trim().slice(0, 30)}" at bottom of page`
					});
					break;
				}
			}
		}
		if (content) content.scrollTop = 0;
		window.scrollTo(0, 0);
		return out;
	});
	const label = `${vp.name}(${vp.width}x${vp.height})`;
	for (const hit of hits) {
		failures.push({ check: hit.check, route, viewport: label, owner: 'hub-neon-builder', detail: hit.detail });
	}
	return failures;
}

async function checkLiveApi500(
	context: BrowserContext,
	baseUrl: string,
	liveSpecs: DeployPageSpec[],
	picturesDir?: string,
	shotsByWidth?: Map<number, Array<{ label: string; file: string }>>
): Promise<AcceptanceFailure[]> {
	const failures: AcceptanceFailure[] = [];
	const page = await context.newPage();
	let capturedError = false;
	try {
		await page.route('**/api/**', (route) => {
			const url = route.request().url();
			if (url.includes('/api/auth/status')) return route.fallback();
			return route.fulfill({
				status: 500,
				contentType: 'application/json',
				body: JSON.stringify({ error: 'Simulated 500' })
			});
		});
		for (const spec of liveSpecs) {
			if (spec.route.includes(':')) continue;
			await page.goto(`${baseUrl}${spec.route}`, { waitUntil: 'domcontentloaded', timeout: 15000 });
			await page.waitForTimeout(400);
			const text = await page.locator('main, [data-page-slot], body').first().innerText();
			const buttons = await page.locator('button').evaluateAll((els) =>
				els
					.filter((el) => el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }))
					.map((el) => (el.textContent ?? '').trim())
			);
			const issue = checkApi500ErrorState(spec.route, text, buttons);
			if (issue) failures.push(issue);
			if (picturesDir && shotsByWidth && !capturedError) {
				capturedError = true;
				for (const vp of VIEWPORTS) {
					await page.setViewportSize({ width: vp.width, height: vp.height });
					await page.waitForTimeout(150);
					const file = join(picturesDir, `Error-${spec.page}-${vp.width}.png`);
					await page.screenshot({ path: file, animations: 'disabled' });
					(shotsByWidth.get(vp.width) ?? []).push({ label: `Error (${spec.page}) ${vp.width}px`, file });
				}
			}
		}
	} finally {
		await page.close();
	}
	return failures;
}

async function checkNoNoopButtons(page: Page, baseUrl: string, route: string): Promise<AcceptanceFailure[]> {
	const failures: AcceptanceFailure[] = [];
	await page.setViewportSize({ width: 1440, height: 900 });
	await page.goto(`${baseUrl}${route}`, { waitUntil: 'domcontentloaded', timeout: 15000 });
	await page.waitForTimeout(350);
	const targets = await page.locator('[data-v7-page] button').evaluateAll((els) =>
		els
			.map((el, idx) => {
				const btn = el as HTMLButtonElement;
				const r = btn.getBoundingClientRect();
				const visible = btn.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && r.width > 0 && r.height > 0;
				const disabled = btn.disabled || btn.getAttribute('aria-disabled') === 'true';
				return { idx, visible, disabled, label: (btn.textContent ?? '').trim() };
			})
			.filter((b) => b.visible && !b.disabled)
	);
	for (const target of targets) {
		const btn = page.locator('[data-v7-page] button').nth(target.idx);
		if (!(await btn.isVisible().catch(() => false))) continue;
		const beforeUrl = page.url();
		const beforeMain = await page.locator('main').first().innerText().catch(() => '');
		const beforeHtml = await page.locator('[data-v7-page]').first().innerHTML().catch(() => '');
		let reqCount = 0;
		const onReq = () => {
			reqCount += 1;
		};
		page.on('request', onReq);
		try {
			await btn.click({ timeout: 3000 });
			await page.waitForTimeout(250);
		} finally {
			page.off('request', onReq);
		}
		const afterUrl = page.url();
		const afterMain = await page.locator('main').first().innerText().catch(() => '');
		const afterHtml = await page.locator('[data-v7-page]').first().innerHTML().catch(() => '');
		if (afterUrl === beforeUrl && reqCount === 0 && afterMain === beforeMain && afterHtml === beforeHtml) {
			failures.push({
				check: 'no-noop-button',
				route,
				viewport: 'desktop(1440x900)',
				owner: 'hub-neon-builder',
				detail: `Enabled button "${target.label || `#${target.idx}`}" had no effect on click (no navigation, request, or visible change)`
			});
		}
		if (afterUrl !== beforeUrl) {
			await page.goto(`${baseUrl}${route}`, { waitUntil: 'domcontentloaded', timeout: 15000 });
			await page.waitForTimeout(300);
		}
	}
	return failures;
}

async function runAcceptance(args: CliArgs) {
	const deployRaw = existsSync(args.deployDoc) ? readFileSync(args.deployDoc, 'utf8') : '';
	const deploySpecs = deployRaw ? parseDeployDoc(deployRaw) : [];
	const releaseTitleMatch = /^#\s+(Hub\s+v\d+)/m.exec(deployRaw);
	const releaseTitle = releaseTitleMatch ? releaseTitleMatch[1] : 'Hub v8';
	const failures: AcceptanceFailure[] = [];
	failures.push(...(await checkSignedOut401(args.baseUrl)));

	const browser = await chromium.launch({ headless: true });
	try {
		const extraHTTPHeaders: Record<string, string> = {};
		if (args.cookieEnv && process.env[args.cookieEnv]) {
			extraHTTPHeaders.cookie = process.env[args.cookieEnv]!;
		}
		const context = await browser.newContext({
			...(args.storageState ? { storageState: args.storageState } : {}),
			...(Object.keys(extraHTTPHeaders).length ? { extraHTTPHeaders } : {})
		});
		if (args.localAuthMock) {
			await context.route('**/api/auth/status', (route) =>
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
			await context.route('**/api/sync/hub-tables', (route) =>
				route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ syncedAt: Date.now(), tables: {} }) })
			);
		}
		const page = await context.newPage();
		await page.goto(`${args.baseUrl}/preview/plans`, { waitUntil: 'domcontentloaded', timeout: 15000 });
		await page.waitForTimeout(400);
		const signedIn = (await page.locator('[data-part="HubPagesShell"], nav.sidebar, nav.tabbar').count()) > 0;
		const picturesDir = args.picturesDir;
		const shotsByWidth = new Map<number, Array<{ label: string; file: string }>>(
			VIEWPORTS.map((v) => [v.width, []])
		);
		let contactSheets: string[] = [];
		if (picturesDir) mkdirSync(picturesDir, { recursive: true });
		if (signedIn) {
			failures.push(...(await checkClientNavAndHistory(page, args.baseUrl)));
			if (picturesDir) {
				// Capture phone More open right after checkClientNavAndHistory leaves phone More open (or open it now)
				await page.setViewportSize({ width: 390, height: 844 });
				const moreVisible = await page.locator('nav.more-menu, [aria-label="More pages"]').first().isVisible().catch(() => false);
				if (!moreVisible) {
					const moreBtn = page.locator('#nav-more, nav.tabbar button:has-text("More")').first();
					if (await moreBtn.isVisible().catch(() => false)) await moreBtn.click();
					await page.waitForTimeout(150);
				}
				const moreFile = join(picturesDir, 'Phone-More-Open-390.png');
				await page.screenshot({ path: moreFile, animations: 'disabled' });
				shotsByWidth.get(390)!.push({ label: 'Phone More open (390px)', file: moreFile });
			}
			const crawledLinks = new Set<string>();
			for (const spec of deploySpecs) {
				const concreteRoute = spec.route.includes(':partId')
					? null
					: spec.route.includes(':itemId')
						? spec.dataMode === 'coming-soon'
							? null
							: spec.route.replace(':itemId', 'ask-1')
						: spec.route.replace(':id', 'reports-portal');
				if (!concreteRoute) continue;
				if ((spec.route.includes(':id') || spec.route.includes(':itemId')) && spec.dataMode === 'coming-soon') continue;
				await page.goto(`${args.baseUrl}${concreteRoute}`, { waitUntil: 'domcontentloaded', timeout: 15000 });
				await page.waitForTimeout(400);
				const bodyText = await page.locator('body').innerText();
				const bannerIssue = checkSampleDataBanner(spec, bodyText);
				if (bannerIssue) failures.push(bannerIssue);
				for (const vp of VIEWPORTS) {
					failures.push(...(await checkViewportLayoutAndButtons(page, concreteRoute, vp)));
					failures.push(...(await checkOverlayClearance(page, concreteRoute, vp)));
					await waitForPageImages(page);
					if (picturesDir) {
						const file = join(picturesDir, `${spec.page}-${vp.width}.png`);
						await page.screenshot({ path: file, animations: 'disabled' });
						shotsByWidth.get(vp.width)!.push({ label: `${spec.page} (${spec.dataMode}) ${vp.width}px`, file });
					}
				}
				for (const cvp of CHROME_OVERLAP_VIEWPORTS) {
					failures.push(...(await checkChromeClickableOverlap(page, concreteRoute, cvp)));
				}
				if (spec.dataMode !== 'coming-soon') {
					failures.push(...(await checkNoNoopButtons(page, args.baseUrl, concreteRoute)));
					if (concreteRoute === '/preview/scheduled') {
						await page.goto(`${args.baseUrl}/preview/scheduled`, { waitUntil: 'domcontentloaded', timeout: 15000 });
						await page.waitForTimeout(300);
						const filterBtns = [
							{ id: '#pg-tracker', name: 'Tracker', expected: 2 },
							{ id: '#pg-claude', name: 'Claude', expected: 2 },
							{ id: '#pg-all', name: 'All', expected: 4 }
						];
						const totalInitial = await page.locator('[data-v7-page] [data-part="ScheduledCard"]').count();
						if (totalInitial === 4) {
							for (const f of filterBtns) {
								const btn = page.locator(f.id).first();
								const isDisabled = await btn.isDisabled().catch(() => true);
								if (isDisabled) {
									failures.push({
										check: 'scheduled-filter-enabled',
										route: '/preview/scheduled',
										owner: 'hub-neon-builder',
										detail: `Scheduled filter button "${f.name}" (${f.id}) is disabled but should filter locally`
									});
									continue;
								}
								await btn.click();
								await page.waitForTimeout(150);
								const count = await page.locator('[data-v7-page] [data-part="ScheduledCard"]').count();
								const pressed = await btn.getAttribute('aria-pressed');
								if (count !== f.expected || pressed !== 'true') {
									failures.push({
										check: 'scheduled-filter-behavior',
										route: '/preview/scheduled',
										owner: 'hub-neon-builder',
										detail: `Scheduled filter "${f.name}" expected ${f.expected} cards + aria-pressed=true, got count=${count} aria-pressed=${pressed}`
									});
								}
							}
						}
					}
					// Collect every link on this page for dynamic link crawl
					const hrefs = await page.locator('main a[href]').evaluateAll((els) =>
						els.map((el) => el.getAttribute('href') ?? '').filter((h) => h.startsWith('/'))
					);
					for (const h of hrefs) {
						const targetPath = h.startsWith('/preview') ? h : `/preview${h}`;
						if (!crawledLinks.has(targetPath)) crawledLinks.add(targetPath);
					}
				}
			}
			// Crawl every discovered link (including dynamic detail & explorer links): Coming soon is fine, error/crash is a failure
			const linkErrors: string[] = [];
			page.on('pageerror', (e) => linkErrors.push(String(e)));
			for (const targetPath of crawledLinks) {
				linkErrors.length = 0;
				const resp = await page.goto(`${args.baseUrl}${targetPath}`, { waitUntil: 'domcontentloaded', timeout: 15000 });
				await page.locator('[data-v7-page], [data-coming-soon="true"]').first().waitFor({ state: 'visible', timeout: 5000 }).catch(() => {});
				const status = resp?.status() ?? 0;
				const hasValidSurface =
					(await page.locator('[data-v7-page], [data-coming-soon="true"]').count()) > 0;
				if (status >= 400 || linkErrors.length > 0 || !hasValidSurface) {
					failures.push({
						check: 'link-crawl',
						route: targetPath,
						owner: 'hub-neon-builder',
						detail: `Crawled link ${targetPath} failed (status=${status}, validSurface=${hasValidSurface}, pageErrors=${linkErrors.join('; ')})`
					});
				}
			}
			// Fixed extra detail & widget picture captures (1440/768/390) when mounted (not coming-soon)
			if (picturesDir) {
				const readySet = new Set(deploySpecs.filter((s) => s.dataMode !== 'coming-soon').map((s) => s.page));
				const extraRoutes: Array<{ name: string; label: string; route: string; requiredPage: string }> = [
					{
						name: 'ProjectPageDetail',
						label: 'ProjectPageDetail (HubHomePage)',
						route: '/preview/projects/reports-portal/parts/pages/HubHomePage',
						requiredPage: 'ProjectPageDetail'
					},
					{
						name: 'ProjectComponentDetail-with-gallery',
						label: 'ProjectComponentDetail (AgentCard)',
						route: '/preview/projects/reports-portal/parts/components/AgentCard',
						requiredPage: 'ProjectComponentDetail'
					},
					{
						name: 'ProjectComponentDetail-with-missing',
						label: 'ProjectComponentDetail (TaskCard)',
						route: '/preview/projects/reports-portal/parts/components/TaskCard',
						requiredPage: 'ProjectComponentDetail'
					},
					{
						name: 'ProjectFactoryDetail-with-preview',
						label: 'ProjectFactoryDetail (BuildFactory)',
						route: '/preview/projects/reports-portal/parts/factories/BuildFactory',
						requiredPage: 'ProjectFactoryDetail'
					},
					{
						name: 'ProjectFactoryDetail-no-preview',
						label: 'ProjectFactoryDetail (ReadTasks)',
						route: '/preview/projects/reports-portal/parts/factories/ReadTasks',
						requiredPage: 'ProjectFactoryDetail'
					}
				];
				for (const item of extraRoutes) {
					if (!readySet.has(item.requiredPage)) continue;
					await page.goto(`${args.baseUrl}${item.route}`, { waitUntil: 'domcontentloaded', timeout: 15000 });
					await page.waitForTimeout(450);
					await waitForPageImages(page);
					if (item.name === 'ProjectComponentDetail-with-gallery') {
						const imgCount = await page.locator('main img').count();
						if (imgCount === 0) {
							failures.push({
								check: 'component-gallery-present',
								route: item.route,
								owner: 'hub-neon-builder',
								detail: `${item.label} rendered 0 gallery images (expected real TestFactory captures)`
							});
						}
					}
					for (const vp of VIEWPORTS) {
						await page.setViewportSize({ width: vp.width, height: vp.height });
						await page.waitForTimeout(150);
						const file = join(picturesDir, `${item.name}-${vp.width}.png`);
						await page.screenshot({ path: file, animations: 'disabled' });
						shotsByWidth.get(vp.width)!.push({ label: `${item.label} ${vp.width}px`, file });
					}
				}
				// FeedbackWidget open and after-send states at 1440/768/390 (when mounted)
				await page.goto(`${args.baseUrl}/preview/home`, { waitUntil: 'domcontentloaded', timeout: 15000 });
				await page.waitForTimeout(400);
				const fbTrigger = page.locator('.v7-topbar-feedback button, button:has-text("Feedback")').first();
				if ((await fbTrigger.count()) > 0 && (await fbTrigger.isVisible().catch(() => false))) {
					for (const vp of VIEWPORTS) {
						await page.setViewportSize({ width: vp.width, height: vp.height });
						await page.goto(`${args.baseUrl}/preview/home`, { waitUntil: 'domcontentloaded', timeout: 15000 });
						await page.waitForTimeout(350);
						await page.locator('.v7-topbar-feedback button, button:has-text("Feedback")').first().click({ force: true });
						await page.waitForTimeout(450);
						const openFile = join(picturesDir, `FeedbackWidget-open-${vp.width}.png`);
						await page.screenshot({ path: openFile, animations: 'disabled' });
						shotsByWidth.get(vp.width)!.push({ label: `FeedbackWidget open ${vp.width}px`, file: openFile });

						const noteInput = page.locator('textarea#feedback-note, textarea').first();
						if ((await noteInput.count()) > 0 && (await noteInput.isVisible().catch(() => false))) {
							await noteInput.fill('Sample feedback note for preview verification.');
							await page.waitForTimeout(120);
						}
						const sendBtn = page.locator('button.btn-send, button:has-text("Send feedback")').first();
						if ((await sendBtn.count()) > 0 && (await sendBtn.isVisible().catch(() => false)) && (await sendBtn.isEnabled().catch(() => false))) {
							await sendBtn.click();
							await page.waitForTimeout(250);
						}
						const afterFile = join(picturesDir, `FeedbackWidget-after-send-${vp.width}.png`);
						await page.screenshot({ path: afterFile, animations: 'disabled' });
						shotsByWidth.get(vp.width)!.push({ label: `FeedbackWidget after-send ${vp.width}px`, file: afterFile });
					}
				}
			}
			const liveSpecs = deploySpecs.filter((s) => s.dataMode === 'live');
			if (liveSpecs.length) {
				failures.push(...(await checkLiveApi500(context, args.baseUrl, liveSpecs, picturesDir, shotsByWidth)));
			}
			if (picturesDir) {
				contactSheets = await renderContactSheets(context, picturesDir, shotsByWidth, releaseTitle);
			}
		}
		await context.close();
		const report = {
			baseUrl: args.baseUrl,
			deployDoc: existsSync(args.deployDoc) ? args.deployDoc : null,
			picturesDir: picturesDir ?? null,
			contactSheets,
			signedInChecked: signedIn,
			passed: failures.length === 0,
			failureCount: failures.length,
			failures
		};
		if (args.json) console.log(JSON.stringify(report, null, 2));
		else {
			console.log(`Hub v7 acceptance (${args.baseUrl}): ${report.passed ? 'PASSED' : `FAILED (${failures.length})`} [signedIn=${signedIn}]`);
			if (contactSheets.length) console.log(`Contact sheets: ${contactSheets.join(', ')}`);
			for (const f of failures) {
				console.log(`- [${f.owner}] ${f.check} ${f.route}${f.viewport ? ` @ ${f.viewport}` : ''}: ${f.detail}`);
			}
		}
		if (!report.passed) process.exitCode = 1;
	} finally {
		await browser.close();
	}
}

if (import.meta.main) {
	runAcceptance(parseArgs(process.argv.slice(2))).catch((err) => {
		console.error(err instanceof Error ? err.message : String(err));
		process.exit(1);
	});
}
