// @harness-uid u_kw7hf3onif
import { createHash } from 'node:crypto';
import type { Browser, Page } from '@playwright/test';
import type {
	ArtboardSize,
	ArtboardTheme
} from '../../../../packages/reports/src/utils/planning-collaboration/designCanvas.types';
import type { ReferenceLayout } from './designReferenceArtboards.types';
import { withArtboardPage } from './designReferenceRender';
import type { DesignProblem, Rendered, SelfCheckAsk } from './designSelfCheck.types';
import type { BoardSnapshot, TopHeaderBox } from './designSelfCheckDefects.types';
import {
	composeSharedShellArtboard,
	expectedShellSelection,
	isNonShellTarget,
	loadSharedShell,
	usesHubShell
} from './designSharedShell';
import type { CanonicalShellShot, SharedHubShell } from './designSharedShell.types';
import { compareShellRegions } from './designShellPixelCompare';

const maxShellPixelDiff = 0.008;
const minHeaderCanvasMatch = 0.45;
const canonicalCache = new Map<string, CanonicalShellShot>();

const toLayout = (artboard: string): ReferenceLayout | undefined => {
	const key = artboard.toLowerCase();
	if (key === 'desktop' || key === 'tablet' || key === 'phone') return key;
	return undefined;
};

/** Measure the page's top header bar box and whether canonical shared-shell markers exist. */
export function findTopHeaderBox(
	page: Page
): Promise<{ topHeader?: TopHeaderBox; hasSharedShell?: boolean }> {
	return page.evaluate(() => {
		const doc = globalThis.document;
		const vw = doc.documentElement.clientWidth || globalThis.innerWidth || 0;
		const candidates = [
			...doc.body.querySelectorAll('header,.topbar,.top,[data-harness-component="page-header"]')
		].filter((el) => {
			if (el.closest('aside,nav,.card,article,[role="dialog"],[aria-modal="true"],.sheet'))
				return false;
			const r = el.getBoundingClientRect();
			return r.top <= 24 && r.height >= 28 && r.height <= 160 && r.width >= vw * 0.45;
		});
		const rect = candidates[0]?.getBoundingClientRect();
		const topHeader = rect
			? {
					x: Math.round(rect.left),
					y: Math.round(rect.top),
					width: Math.round(rect.width),
					height: Math.round(rect.height)
				}
			: undefined;
		const hasSharedShell = Boolean(
			doc.body.querySelector(
				'[data-harness-component="sidebar"],[data-harness-component="phone-tab-bar"]'
			)
		);
		return {
			...(topHeader ? { topHeader } : {}),
			...(hasSharedShell ? { hasSharedShell: true } : {})
		};
	});
}

function headerRegionFor(
	layout: ReferenceLayout,
	size: ArtboardSize,
	sidebarWidth: number,
	topHeader?: TopHeaderBox
): TopHeaderBox {
	const contentLeft = layout === 'phone' ? 0 : Math.min(size.width - 1, Math.max(0, sidebarWidth));
	if (!topHeader) {
		return {
			x: contentLeft,
			y: 0,
			width: Math.max(1, size.width - contentLeft),
			height: layout === 'phone' ? 54 : 62
		};
	}
	const x = Math.max(contentLeft, Math.floor(topHeader.x));
	const y = Math.max(0, Math.floor(topHeader.y));
	const right = Math.min(size.width, Math.ceil(topHeader.x + topHeader.width));
	const maxBand = layout === 'phone' ? 32 : 44;
	const height = Math.max(24, Math.min(maxBand, size.height - y, Math.floor(topHeader.height) - 2));
	return { x, y, width: Math.max(1, right - x), height };
}

async function renderCanonicalShell(
	browser: Browser,
	shell: SharedHubShell,
	spec: { target: string; layout: ReferenceLayout; size: ArtboardSize; theme: ArtboardTheme }
): Promise<CanonicalShellShot> {
	const { target, layout, size, theme } = spec;
	const { html } = composeSharedShellArtboard(shell, target, { layout, size }, '');
	const key = createHash('sha256')
		.update(`${theme}\0${size.width}x${size.height}\0${html}`)
		.digest('hex');
	const cached = canonicalCache.get(key);
	if (cached) return cached;
	const shot = await withArtboardPage(browser, { html, size, theme }, async (page) => {
		const png = await page.screenshot();
		const shellBox = await page.evaluate(
			({ isPhone, w, h }) => {
				const sel = isPhone
					? '[data-harness-component="phone-tab-bar"]'
					: '[data-harness-component="sidebar"]';
				const r = globalThis.document.querySelector(sel)?.getBoundingClientRect();
				if (!r)
					return isPhone
						? { x: 0, y: h - 78, width: w, height: 78 }
						: { x: 0, y: 0, width: 220, height: h };
				return {
					x: Math.max(0, Math.floor(r.left)),
					y: Math.max(0, Math.floor(r.top)),
					width: Math.min(w, Math.ceil(r.width)),
					height: Math.min(h, Math.ceil(r.height))
				};
			},
			{ isPhone: layout === 'phone', w: size.width, h: size.height }
		);
		return { png, shellBox };
	});
	canonicalCache.set(key, shot);
	return shot;
}

async function checkShotPixels(
	page: Page,
	ctx: { browser: Browser; shell: SharedHubShell; target: string; hasReferences?: boolean },
	shot: Rendered,
	snapshot?: BoardSnapshot
): Promise<DesignProblem[]> {
	const layout = toLayout(shot.artboard);
	if (!layout) return [];
	const size = { width: shot.width, height: shot.height };
	const strictShell = !ctx.hasReferences || Boolean(snapshot?.hasSharedShell);
	const canon = await renderCanonicalShell(ctx.browser, ctx.shell, {
		target: ctx.target,
		layout,
		size,
		theme: shot.theme
	});
	const headerBox = headerRegionFor(layout, size, canon.shellBox.width, snapshot?.topHeader);
	const m = await compareShellRegions(page, shot.bytes, canon.png, {
		size,
		shellBox: canon.shellBox,
		headerBox
	});
	const problems: DesignProblem[] = [];
	const regionName = layout === 'phone' ? 'phone bottom tab bar' : 'left sidebar';
	if (strictShell && m.shellDiff > maxShellPixelDiff) {
		problems.push({
			artboard: shot.artboard,
			theme: shot.theme,
			problem: `${shot.artboard} (${shot.theme}) shell region differs pixel-wise from the approved Harness Hub shell (${(m.shellDiff * 100).toFixed(1)}% of pixels differ in ${regionName}).`
		});
	}
	if (m.headerMatch < minHeaderCanvasMatch) {
		problems.push({
			artboard: shot.artboard,
			theme: shot.theme,
			problem: `${shot.artboard} (${shot.theme}) top header bar background (${m.dominantRgb}, ${Math.round(m.headerMatch * 100)}% matches approved shell ${m.expectedRgb}) drifts from the approved Harness Hub shell canvas colour; use var(--hx-color-background), never var(--hx-color-surface).`
		});
	}
	return problems;
}

const shouldSkipPixelCheck = (target: string, snapshots: BoardSnapshot[]) =>
	isNonShellTarget(target) ||
	!usesHubShell(target) ||
	(snapshots.length > 0 && snapshots.every((s) => s.isOverlay)) ||
	!expectedShellSelection(target).sidebar;

/** Pixel-wise compare sidebar/tab-bar regions and top header bar canvas colour against the shared Hub shell. */
export async function shellPixelProblems(
	ask: Pick<SelfCheckAsk, 'browser' | 'root' | 'target' | 'hasReferences'>,
	made: Rendered[],
	snapshots: BoardSnapshot[]
): Promise<DesignProblem[]> {
	if (shouldSkipPixelCheck(ask.target, snapshots)) return [];
	const shell = await loadSharedShell(ask.root ?? process.cwd());
	const byBoard = new Map(snapshots.map((s) => [s.artboard, s]));
	const ctx = {
		browser: ask.browser,
		shell,
		target: ask.target,
		hasReferences: ask.hasReferences
	};
	const problems: DesignProblem[] = [];
	const page = await ask.browser.newPage();
	try {
		for (const shot of made) {
			problems.push(...(await checkShotPixels(page, ctx, shot, byBoard.get(shot.artboard))));
		}
	} finally {
		await page.close();
	}
	return problems;
}
