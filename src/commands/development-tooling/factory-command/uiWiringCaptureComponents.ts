// @harness-uid u_kw7hf3onif
import type { Browser } from '@playwright/test';
import { pickArtboardForViewport } from './uiWiringArtboards';
import { buildCalloutLists, measureBindings, openArtboard } from './uiWiringMeasure';
import { cropObstacles, measureTextObstacles } from './uiWiringPlacement';
import {
	pngDimensions,
	toDataUri,
	unionClip,
	VIEWPORT_ORDER,
	VIEWPORT_SIZES
} from './uiWiringViews';
import type {
	AnnotatedView,
	CropContext,
	DesignArtboardSource,
	MeasureResult,
	ViewViewport,
	WiringBinding
} from './uiWiringViews.types';

function componentTitle(path: string): string {
	return (path.split('/').pop() ?? path).replace(/\.svelte$/i, '') || path;
}

export function viewportForBoard(
	board: DesignArtboardSource,
	viewport: ViewViewport
): { width: number; height: number } {
	if (board.viewport === viewport && board.width && board.height) {
		return { width: board.width, height: board.height };
	}
	return VIEWPORT_SIZES[viewport];
}

export async function appendCroppedComponents(
	ctx: CropContext,
	comps: string[],
	views: AnnotatedView[]
): Promise<void> {
	for (const comp of comps) {
		if (ctx.compBoards.some((b) => b.component === comp)) continue;
		const compIdx = new Set(
			ctx.bindings.map((b, i) => (b.component === comp ? i : -1)).filter((i) => i >= 0)
		);
		const compMatched = ctx.measured.matched.filter((m) => compIdx.has(m.bindingIndex));
		if (!compMatched.length) continue;
		const clip = unionClip(
			compMatched.map((m) => m.box),
			ctx.dims
		);
		if (!clip) continue;
		const buf = await ctx.page.screenshot({ type: 'png', clip, fullPage: true });
		const cropDims = pngDimensions(buf);
		const sub: MeasureResult = {
			matched: compMatched,
			unmatched: ctx.measured.unmatched.filter((i) => compIdx.has(i))
		};
		const { callouts, unmatched } = buildCalloutLists(ctx.bindings, sub, {
			x: clip.x,
			y: clip.y
		});
		const title = componentTitle(comp);
		const obstacles = cropObstacles(ctx.obstacles, clip);
		views.push({
			id: `component-${title.toLowerCase()}-${ctx.viewport}`,
			scope: 'component',
			title,
			component: comp,
			viewport: ctx.viewport,
			width: cropDims.width,
			height: cropDims.height,
			imageDataUri: toDataUri(buf),
			callouts,
			...(unmatched.length ? { unmatched } : {}),
			...(obstacles.length ? { obstacles } : {})
		});
	}
}

export async function appendDedicatedComponents(
	browser: Browser,
	bindings: WiringBinding[],
	compBoards: DesignArtboardSource[],
	views: AnnotatedView[]
): Promise<void> {
	const comps = [...new Set(compBoards.map((b) => b.component).filter(Boolean) as string[])];
	for (const comp of comps) {
		const boards = compBoards.filter((b) => b.component === comp);
		const compBindings = bindings.filter((b) => b.component === comp);
		for (const viewport of VIEWPORT_ORDER) {
			const board = pickArtboardForViewport(boards, viewport);
			if (!board) continue;
			const { page, close } = await openArtboard(
				browser,
				board.html,
				viewportForBoard(board, viewport),
				board.width
			);
			try {
				const measured = await measureBindings(page, compBindings);
				const obstacles = await measureTextObstacles(page);
				const buf = await page.screenshot({ type: 'png', fullPage: true });
				const dims = pngDimensions(buf);
				const { callouts, unmatched } = buildCalloutLists(compBindings, measured);
				const title = componentTitle(comp);
				views.push({
					id: `component-${title.toLowerCase()}-${viewport}`,
					scope: 'component',
					title,
					component: comp,
					viewport,
					width: dims.width,
					height: dims.height,
					imageDataUri: toDataUri(buf),
					callouts,
					...(unmatched.length ? { unmatched } : {}),
					...(obstacles.length ? { obstacles } : {})
				});
			} finally {
				await close();
			}
		}
	}
}
