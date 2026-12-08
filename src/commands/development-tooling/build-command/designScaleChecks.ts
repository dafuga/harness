// @harness-uid u_kw7hf3onif
import type { Page } from '@playwright/test';
import { isOverlayDesignTarget } from './designConcurrency';
import type { DesignProblem } from './designSelfCheck.types';
import type { BoardSnapshot, FlatTileSnapshot } from './designSelfCheckDefects.types';

const minDesktopBodyPx = 12.5;
const maxPhoneDeltaPx = 2.5;
const minContentWidthRatio = 0.72;
const maxTileAspectRatio = 2.6;
const maxFlatTileHeightPx = 120;

const issue = (artboard: string, problem: string): DesignProblem => ({ artboard, problem });

function isWideBoard(board: BoardSnapshot): boolean {
	return (board.artboard === 'Desktop' || board.artboard === 'Tablet') && !board.isOverlay;
}

function findBodyFontPx(page: Page): Promise<number | undefined> {
	return page.evaluate(() => {
		const doc = globalThis.document;
		const round1 = (n: number) => Math.round(n * 10) / 10;
		const skip = 'nav,aside,header,h1,h2,h3,button,[role="dialog"]';
		const caption =
			'[class*="meta" i],[class*="eyebrow" i],[class*="status" i],[class*="caption" i],[class*="muted" i]';
		const samples = [...doc.body.querySelectorAll('p,li,article,[class*="tile" i],.row')]
			.filter(
				(el) => !el.closest(skip) && !el.matches(caption) && (el.textContent?.trim().length ?? 0) > 0
			)
			.map((el) => ({
				r: el.getBoundingClientRect(),
				px: parseFloat(globalThis.getComputedStyle(el).fontSize)
			}))
			.filter(({ r, px }) => r.width > 0 && r.height > 0 && Number.isFinite(px) && px > 0)
			.map(({ px }) => px)
			.sort((a, b) => a - b);
		if (samples.length) return round1(samples[Math.floor(samples.length / 2)]);
		const fallbackPx = parseFloat(globalThis.getComputedStyle(doc.body).fontSize) || 0;
		return fallbackPx > 0 ? round1(fallbackPx) : undefined;
	});
}

function findContentWidthRatio(page: Page): Promise<number | undefined> {
	return page.evaluate(() => {
		const doc = globalThis.document;
		const shellContent = doc.body.querySelector('.hub-shell-content');
		const aside = doc.body.querySelector('aside,nav.sidebar');
		const asideW = aside ? aside.getBoundingClientRect().width : 0;
		const avail = shellContent
			? shellContent.getBoundingClientRect().width
			: globalThis.innerWidth - asideW;
		const rootEl =
			shellContent?.firstElementChild ??
			doc.body.querySelector('main > *, main, body > div, body > section');
		const rootW = rootEl ? rootEl.getBoundingClientRect().width : avail;
		if (avail <= 0 || rootW <= 0) return undefined;
		return Math.round((Math.min(rootW, avail) / avail) * 100) / 100;
	});
}

function findFlatTiles(page: Page): Promise<FlatTileSnapshot[]> {
	return page.evaluate(() => {
		const doc = globalThis.document;
		const shellSkip =
			'body,main,.app,.hub-frame,.hub-shell-frame,.hub-shell-content,[role="toolbar"],[class*="action" i],[class*="button" i],[class*="chip" i]';
		const controlSel = 'button,a,input,select,[role="button"],[role="search"]';
		const tileSel = '[class*="tile" i],[class*="card" i]';
		const isTileChild = (el: Element, r: DOMRect) =>
			r.width >= 180 &&
			r.height >= 24 &&
			(!el.matches(controlSel) || (el.matches(tileSel) && r.height >= 48));
		const gridKind = (box: Element): 'grid' | 'flex' | null => {
			const cs = globalThis.getComputedStyle(box);
			if (cs.display === 'grid' || cs.display === 'inline-grid') return 'grid';
			return cs.display === 'flex' && cs.flexWrap === 'wrap' ? 'flex' : null;
		};
		const isUniformGrid = (tiles: Array<{ tag: string; r: DOMRect }>, kind: 'grid' | 'flex') => {
			if (tiles.length < (kind === 'flex' ? 3 : 2)) return false;
			const cols = new Set(tiles.map(({ r }) => Math.round(r.left / 40))).size;
			const ws = tiles.map(({ r }) => r.width);
			return (
				cols >= 2 &&
				new Set(tiles.map(({ tag }) => tag)).size === 1 &&
				Math.max(...ws) <= Math.min(...ws) * 1.25
			);
		};
		const readFlat = (box: Element): FlatTileSnapshot | null => {
			const kind = gridKind(box);
			if (!kind) return null;
			const tiles = [...box.children]
				.map((el) => ({ tag: el.tagName, r: el.getBoundingClientRect(), el }))
				.filter(({ el, r }) => isTileChild(el, r));
			if (!isUniformGrid(tiles, kind)) return null;
			const worst = tiles
				.map(({ r }) => r)
				.reduce((a, b) => (a.width / a.height >= b.width / b.height ? a : b));
			const ratio = Math.round((worst.width / worst.height) * 10) / 10;
			if (ratio <= 2.6 || worst.height >= 120) return null;
			const cols = new Set(tiles.map(({ r }) => Math.round(r.left / 40))).size;
			return {
				tileWidth: Math.round(worst.width),
				tileHeight: Math.round(worst.height),
				ratio,
				columns: cols
			};
		};
		return [...doc.body.querySelectorAll('div,ul,ol,section')]
			.filter(
				(el) => !el.matches(shellSkip) && !el.closest('nav,header,aside,footer,[role="dialog"]')
			)
			.map(readFlat)
			.filter((x): x is FlatTileSnapshot => x !== null);
	});
}

/** Measure body font size, content width fill ratio, and flat horizontal-bar tiles. */
export async function findScaleMetrics(page: Page): Promise<{
	bodyFontPx?: number;
	contentWidthRatio?: number;
	flatTiles: FlatTileSnapshot[];
}> {
	const [bodyFontPx, contentWidthRatio, flatTiles] = await Promise.all([
		findBodyFontPx(page),
		findContentWidthRatio(page),
		findFlatTiles(page)
	]);
	return {
		...(bodyFontPx !== undefined ? { bodyFontPx } : {}),
		...(contentWidthRatio !== undefined ? { contentWidthRatio } : {}),
		flatTiles
	};
}

function bodyFontProblems(snapshots: BoardSnapshot[]): DesignProblem[] {
	const phone = snapshots.find((s) => s.artboard === 'Phone');
	const problems: DesignProblem[] = [];
	for (const board of snapshots.filter(isWideBoard)) {
		if (board.bodyFontPx === undefined) continue;
		if (phone?.bodyFontPx !== undefined && board.bodyFontPx < phone.bodyFontPx - maxPhoneDeltaPx) {
			problems.push(
				issue(
					board.artboard,
					`${board.artboard} body text (${board.bodyFontPx}px) is smaller than Phone (${phone.bodyFontPx}px); keep ${board.artboard} body text at least as large as Phone (>= ${phone.bodyFontPx}px).`
				)
			);
		} else if (board.bodyFontPx < minDesktopBodyPx) {
			problems.push(
				issue(
					board.artboard,
					`${board.artboard} body text is too small (${board.bodyFontPx}px); use at least 14px-16px body text.`
				)
			);
		}
	}
	return problems;
}

function contentWidthProblems(snapshots: BoardSnapshot[]): DesignProblem[] {
	return snapshots.filter(isWideBoard).flatMap((board) => {
		if (board.contentWidthRatio === undefined || board.contentWidthRatio >= minContentWidthRatio)
			return [];
		const pct = Math.round(board.contentWidthRatio * 100);
		return [
			issue(
				board.artboard,
				`${board.artboard} main content only fills ${pct}% of the available width; let the page content fill the full available width without a narrow inner frame.`
			)
		];
	});
}

function flatTileProblems(snapshots: BoardSnapshot[]): DesignProblem[] {
	return snapshots.filter(isWideBoard).flatMap((board) => {
		const worst = (board.flatTiles ?? [])
			.filter((t) => t.ratio > maxTileAspectRatio && t.tileHeight < maxFlatTileHeightPx)
			.sort((a, b) => b.ratio - a.ratio)[0];
		if (!worst) return [];
		return [
			issue(
				board.artboard,
				`${board.artboard} draws wide flat bar tiles (${worst.tileWidth}x${worst.tileHeight}px, ${worst.ratio}:1); keep tiles compact and near-square (rule 7, aspect ratio <= ${maxTileAspectRatio}:1) using more columns, larger typography, and balanced padding.`
			)
		];
	});
}

/**
 * Self-check scale rules (#1438): Desktop/Tablet body text >= Phone, content fills available width,
 * and (for new page designs without reference layouts) tiles stay compact/near-square instead of wide flat bars.
 * @pure
 */
export function scaleRuleProblems(
	snapshots: BoardSnapshot[],
	hasReferences = false,
	target = ''
): DesignProblem[] {
	const isOverlay = isOverlayDesignTarget(target);
	return [
		...bodyFontProblems(snapshots),
		...(!isOverlay ? contentWidthProblems(snapshots) : []),
		...(!hasReferences && !isOverlay ? flatTileProblems(snapshots) : [])
	];
}
