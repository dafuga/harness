import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Browser, Page } from '@playwright/test';
import { compile } from 'svelte/compiler';
import { loadChromium } from '../../../src/services/planning-collaboration/design-canvas-service/loadChromium';
import { uiRuntime } from '../../../src/commands/development-tooling/factory-command/factoryRunUiRuntime';
import { addReusedPlanModules } from '../../../src/commands/development-tooling/factory-command/factoryRunUiReusedModules';
import { ensurePageHeadingModule, loadAcceptedBundleFiles } from './collect-part-previews.builds';
import { loadHubThemeCss } from './collect-part-previews.images';
import type {
	AcceptedBuildEntry,
	ComponentClipTarget,
	RenderedComponentClip
} from './collect-part-previews.types';

const WIDE_STRIP_COMPONENTS = new Set(['AskCard', 'ReminderCard']);
const ORIGIN = 'https://candidate.invalid';

async function buildClipPageModules(
	root: string,
	accepted: Map<string, AcceptedBuildEntry>,
	build: AcceptedBuildEntry,
	baseCss: string
): Promise<Map<string, string> | null> {
	const stdoutPath = join(build.pageDir, 'stdout.json');
	const wiringPath = join(build.pageDir, 'ui-wiring.json');
	if (!existsSync(wiringPath)) return null;
	const out = existsSync(stdoutPath) ? JSON.parse(readFileSync(stdoutPath, 'utf8')) : {};
	const files = loadAcceptedBundleFiles(build, out);
	const pageFile =
		files.find((f) => f.path.includes('/pages/')) ??
		files.find((f) => /Page\.svelte$/.test(f.path)) ??
		files[0];
	if (!pageFile) return null;
	const wiring = JSON.parse(readFileSync(wiringPath, 'utf8'));
	const pop = (wiring.states ?? []).find((s: { name?: string }) => s.name === 'populated');
	const fp = pop?.fixtureProps ?? {};
	const props = fp[pageFile.path] ?? Object.values(fp)[0] ?? {};
	const modules = new Map<string, string>();
	for (const f of files) {
		try {
			modules.set('/' + f.path, compile(f.content, { filename: f.path, modernAst: true, css: 'injected' }).js.code);
		} catch {
			// skip uncompilable auxiliary file
		}
	}
	const planCommit = out.reusedComponents?.[0]?.commit;
	if (planCommit) addReusedPlanModules(root, planCommit, modules);
	const localHead = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
	addReusedPlanModules(root, localHead, modules);
	ensurePageHeadingModule(root, accepted, modules);
	const imports = await uiRuntime('preview-clip', modules);
	modules.set(
		'/mount.js',
		`import { mount } from "svelte"; import App from "/${pageFile.path}";
		const raw = ${JSON.stringify(props)};
		const props = new Proxy(raw, { get(t, k) { return k in t ? t[k] : () => {}; } });
		mount(App, { target: document.getElementById("root"), props });`
	);
	modules.set(
		'/',
		`<!doctype html><html data-theme="light"><head>
		<style>
			${baseCss}
			html, body { margin: 0; padding: 32px; background: var(--hx-color-background, #f2efe3); color: var(--hx-color-text, #0d1a26); font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; }
		</style>
		<script type="importmap">${imports}</script>
		</head><body><div id="root"></div><script type="module" src="/mount.js"></script></body></html>`
	);
	return modules;
}

async function captureComponentClipAtViewport(
	page: Page,
	comp: string,
	vpW: number,
	vpH: number,
	air: number
): Promise<{ pngBytes: Buffer; visibleText: string } | null> {
	await page.setViewportSize({ width: vpW, height: vpH });
	await page.waitForTimeout(80);
	const box = await page.evaluate((partName) => {
		const rawEl = document.querySelector(`[data-part="${partName}"]`) as HTMLElement | null;
		if (!rawEl) return null;
		const rawRect = rawEl.getBoundingClientRect();
		const el =
			rawRect.height < 36
				? ((rawEl.closest('li.status-card, article, .hx-card, .ny-tile') as HTMLElement | null) ?? rawEl)
				: rawEl;
		const hidden: Array<{ node: HTMLElement; prev: string }> = [];
		for (const other of Array.from(document.querySelectorAll(`[data-part="${partName}"], article, li`))) {
			const h = other as HTMLElement;
			if (h === el || h.contains(el) || el.contains(h)) continue;
			hidden.push({ node: h, prev: h.style.visibility });
			h.style.visibility = 'hidden';
		}
		(window as unknown as { __restoreHidden?: () => void }).__restoreHidden = () => {
			for (const { node, prev } of hidden) node.style.visibility = prev;
		};
		const r = el.getBoundingClientRect();
		if (r.width < 12 || r.height < 12) return null;
		let [minL, minT, maxR, maxB] = [r.left, r.top, r.right, r.bottom];
		for (const desc of Array.from(el.querySelectorAll('*'))) {
			const cs = getComputedStyle(desc);
			if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) <= 0) continue;
			const hasBg = cs.backgroundColor !== 'rgba(0, 0, 0, 0)' && cs.backgroundColor !== 'transparent';
			const hasBorder =
				parseFloat(cs.borderTopWidth) > 0 || parseFloat(cs.borderRightWidth) > 0 ||
				parseFloat(cs.borderBottomWidth) > 0 || parseFloat(cs.borderLeftWidth) > 0;
			const tag = desc.tagName.toLowerCase();
			if (!hasBg && !hasBorder && tag !== 'img' && tag !== 'svg' && tag !== 'button') continue;
			const dr = desc.getBoundingClientRect();
			if (dr.width <= 0 || dr.height <= 0) continue;
			if (dr.left < minL) minL = dr.left;
			if (dr.top < minT) minT = dr.top;
			if (dr.right > maxR) maxR = dr.right;
			if (dr.bottom > maxB) maxB = dr.bottom;
		}
		const visibleText = (el.innerText || el.textContent || '').replace(/\s+/g, ' ').trim();
		return { x: minL, y: minT, width: maxR - minL, height: maxB - minT, visibleText };
	}, comp);
	if (!box) {
		await page.evaluate(() => (window as unknown as { __restoreHidden?: () => void }).__restoreHidden?.());
		return null;
	}
	const x = Math.max(0, Math.floor(box.x - air));
	const y = Math.max(0, Math.floor(box.y - air));
	const w = Math.min(vpW - x, Math.ceil(box.width + air * 2));
	const h = Math.min(vpH - y, Math.ceil(box.height + air * 2));
	const pngBytes = await page.screenshot({ type: 'png', clip: { x, y, width: w, height: h } });
	await page.evaluate(() => (window as unknown as { __restoreHidden?: () => void }).__restoreHidden?.());
	return { pngBytes, visibleText: box.visibleText };
}

async function captureSingleComponentClip(page: Page, comp: string) {
	const isWideStrip = WIDE_STRIP_COMPONENTS.has(comp);
	const desktop = await captureComponentClipAtViewport(page, comp, isWideStrip ? 640 : 1440, isWideStrip ? 900 : 1200, isWideStrip ? 0 : 24);
	if (!desktop) return null;
	const tablet = await captureComponentClipAtViewport(page, comp, 768, 1024, isWideStrip ? 0 : 16);
	const phone = await captureComponentClipAtViewport(page, comp, 390, 844, isWideStrip ? 0 : 10);
	const galleryClips: Partial<Record<'desktop' | 'tablet' | 'phone', Buffer>> = {
		desktop: desktop.pngBytes,
		...(tablet ? { tablet: tablet.pngBytes } : {}),
		...(phone ? { phone: phone.pngBytes } : {})
	};
	return { pngBytes: desktop.pngBytes, galleryClips, visibleText: desktop.visibleText };
}

async function renderPageGroup(
	browser: Browser,
	modules: Map<string, string>,
	components: string[],
	meta: { receiptSha256: string; runId: string; commit?: string },
	results: Map<string, RenderedComponentClip>
): Promise<void> {
	const ctx = await browser.newContext({ offline: true, viewport: { width: 1440, height: 1200 }, deviceScaleFactor: 2 });
	await ctx.route('**/*', (route) => {
		const u = new URL(route.request().url());
		if (u.origin !== ORIGIN) return route.abort();
		const body = modules.get(u.pathname);
		if (!body) return route.abort();
		return route.fulfill({ contentType: u.pathname === '/' ? 'text/html; charset=utf-8' : 'text/javascript; charset=utf-8', body });
	});
	const page = await ctx.newPage();
	try {
		await page.goto(ORIGIN + '/', { waitUntil: 'load' });
		await page.waitForTimeout(120);
		for (const comp of components) {
			const clipped = await captureSingleComponentClip(page, comp);
			if (clipped) results.set(comp, { ...clipped, ...meta });
		}
	} finally {
		await ctx.close();
	}
}

/** Render accepted pages at 2x in headless Chromium and clip each child [data-part="<Component>"] (+24px air). */
export async function renderComponentClipsFromAcceptedPages(
	root: string,
	accepted: Map<string, AcceptedBuildEntry>,
	componentTargets: ComponentClipTarget[]
): Promise<Map<string, RenderedComponentClip>> {
	const results = new Map<string, RenderedComponentClip>();
	if (!componentTargets.length) return results;
	const byPageDir = new Map<string, { build: AcceptedBuildEntry; receiptSha256: string; components: string[] }>();
	for (const item of componentTargets) {
		const existing = byPageDir.get(item.build.pageDir);
		if (existing) existing.components.push(item.component);
		else byPageDir.set(item.build.pageDir, { build: item.build, receiptSha256: item.receiptSha256, components: [item.component] });
	}
	const baseCss = loadHubThemeCss(root);
	const chromium = await loadChromium(root);
	const browser = await chromium.launch({ chromiumSandbox: true });
	try {
		for (const { build, receiptSha256, components } of byPageDir.values()) {
			const modules = await buildClipPageModules(root, accepted, build, baseCss);
			if (!modules) continue;
			await renderPageGroup(browser, modules, components, { receiptSha256, runId: build.runId, commit: build.commit }, results);
		}
	} finally {
		await browser.close();
	}
	return results;
}
