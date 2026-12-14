import { join } from 'node:path';
import type { BrowserContext, Page } from '@playwright/test';
import {
	checkApi500ErrorState,
	type AcceptanceFailure,
	type DeployPageSpec
} from './verify-v7-acceptance.helpers';
import { VIEWPORTS, type ShotRecord, type ViewportSpec } from './verify-v7-acceptance.types';

export async function checkSignedOut401(baseUrl: string): Promise<AcceptanceFailure[]> {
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

export async function checkOverlayClearance(
	page: Page,
	route: string,
	vp: ViewportSpec
): Promise<AcceptanceFailure[]> {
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
	return hits.map((hit) => ({
		check: hit.check,
		route,
		viewport: label,
		owner: 'hub-neon-builder',
		detail: hit.detail
	}));
}

export async function checkLiveApi500(
	context: BrowserContext,
	baseUrl: string,
	liveSpecs: DeployPageSpec[],
	picturesDir?: string,
	shotsByWidth?: Map<number, ShotRecord[]>
): Promise<AcceptanceFailure[]> {
	const failures: AcceptanceFailure[] = [];
	const page = await context.newPage();
	let capturedError = false;
	try {
		await page.route('**/api/**', (route) => {
			if (route.request().url().includes('/api/auth/status')) return route.fallback();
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

export { checkNoNoopButtons, checkScheduledFilters } from './verify-v7-acceptance.interactions';
