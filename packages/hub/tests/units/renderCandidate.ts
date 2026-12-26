import { comparisonCss } from '../../../../src/commands/planning-collaboration/design-command/prototypeComparisonMode';
import type { Browser, Page } from '../../../../test/support/browserTest';
import type {
	CandidateRenderJob,
	CandidateRenderResult,
	CandidateRenderShot
} from '../../../../scripts/shared-checks/checkUnitCandidate';

const CANDIDATE_ORIGIN = 'https://candidate.invalid';
const VIEWPORTS = {
	phone: { width: 390, height: 844 },
	tablet: { width: 834, height: 1194 },
	desktop: { width: 1440, height: 900 }
} as const;

async function collectDomTexts(page: Page) {
	return page.evaluate(() => {
		const out: Array<{ text: string; x: number; y: number; width: number; height: number }> = [];
		const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
		for (let node = walker.nextNode(); node && out.length < 30; node = walker.nextNode()) {
			const text = (node.textContent ?? '').trim();
			const el = node.parentElement;
			if (!text || !el) continue;
			const rect = el.getBoundingClientRect();
			if (rect.width <= 0 || rect.height <= 0) continue;
			out.push({
				text: text.slice(0, 80),
				x: Math.round(rect.x),
				y: Math.round(rect.y),
				width: Math.round(rect.width),
				height: Math.round(rect.height)
			});
		}
		return out;
	});
}

async function captureCandidateCrop(
	browser: Browser,
	modules: Map<string, string>,
	crop: CandidateRenderJob['crops'][number]
): Promise<CandidateRenderShot> {
	const size = VIEWPORTS[crop.viewport];
	const page = await browser.newPage({
		viewport: size,
		timezoneId: 'UTC',
		locale: 'en-US',
		deviceScaleFactor: 1,
		reducedMotion: 'reduce',
		serviceWorkers: 'block'
	});
	const errors: string[] = [];
	page.on('pageerror', (e) => errors.push(e.message));
	page.on('console', (e) => {
		if (e.type() === 'error') errors.push(e.text());
	});
	try {
		await page.route('**/*', (route) => {
			const url = new URL(route.request().url());
			const body = modules.get(url.pathname);
			if (url.origin !== CANDIDATE_ORIGIN || !body) return route.abort();
			const contentType = url.pathname === '/' ? 'text/html; charset=utf-8' : 'text/javascript';
			return route.fulfill({ contentType, body });
		});
		await page.goto(`${CANDIDATE_ORIGIN}/?state=${encodeURIComponent(crop.state)}`, {
			waitUntil: 'load',
			timeout: 10000
		});
		if (crop.kind !== 'component' || crop.part !== 'LabelOverlayToggle')
			await page.addStyleTag({ content: comparisonCss });
		await page.evaluate(async () => {
			await document.fonts.ready;
			await new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())));
		});
		const shotOpts = { animations: 'disabled', caret: 'hide' } as const;
		const locator = page.locator(`[data-part="${crop.part}"]:visible`).first();
		const hasLocator = (await locator.count()) > 0;
		const png =
			crop.kind === 'component' && hasLocator
				? await locator.screenshot({ ...shotOpts, timeout: 3000 })
				: await page.screenshot(shotOpts);
		const domTexts = await collectDomTexts(page);
		if (errors.length) throw new Error('Render error: ' + errors[0]?.slice(0, 120));
		return {
			cropId: crop.id,
			state: crop.state,
			viewport: crop.viewport,
			width: png.readUInt32BE(16),
			height: png.readUInt32BE(20),
			bytes: png.toString('base64'),
			domTexts
		};
	} finally {
		await page.close();
	}
}

/** Renders a compiled candidate UI part on the warm Playwright browser across all requested crops. */
export async function renderCandidateOnBrowser(
	browser: Browser,
	job: CandidateRenderJob
): Promise<CandidateRenderResult> {
	const started = performance.now();
	try {
		const modules = new Map<string, string>(job.modules);
		const shots: CandidateRenderShot[] = new Array(job.crops.length);
		const concurrency = Math.min(4, Math.max(1, job.crops.length));
		let next = 0;
		await Promise.all(
			Array.from({ length: concurrency }, async () => {
				while (next < job.crops.length) {
					const idx = next++;
					shots[idx] = await captureCandidateCrop(browser, modules, job.crops[idx]!);
				}
			})
		);
		return { id: job.id, shots, elapsedMs: Math.round(performance.now() - started) };
	} catch (error) {
		return {
			id: job.id,
			error: error instanceof Error ? error.message.slice(0, 200) : 'Candidate render failed',
			elapsedMs: Math.round(performance.now() - started)
		};
	}
}
