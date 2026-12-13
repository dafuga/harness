// @harness-uid u_kw7hf3onif
import type { Browser } from '@playwright/test';
import type { z } from 'zod';
import { loadChromium } from '../../../services/planning-collaboration/design-canvas-service/loadChromium';
import { pickArtboardForViewport, resolveDesignArtboards } from './uiWiringArtboards';
import {
	buildCalloutLists,
	captureStateThumbnails,
	measureBindings,
	openArtboard
} from './uiWiringMeasure';
import { componentMappings, type wiring } from './uiWiringPlan';
import {
	pngDimensions,
	toDataUri,
	unionClip,
	VIEWPORT_ORDER,
	VIEWPORT_SIZES
} from './uiWiringViews';
import type {
	AnnotatedView,
	CaptureOutput,
	CropContext,
	DesignArtboardSource,
	MeasureResult,
	ViewViewport,
	WiringBinding
} from './uiWiringViews.types';

function componentTitle(path: string): string {
	return (path.split('/').pop() ?? path).replace(/\.svelte$/i, '') || path;
}

function viewportForBoard(
	board: DesignArtboardSource,
	viewport: ViewViewport
): { width: number; height: number } {
	if (board.viewport === viewport && board.width && board.height) {
		return { width: board.width, height: board.height };
	}
	return VIEWPORT_SIZES[viewport];
}

async function appendCroppedComponents(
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
			...(unmatched.length ? { unmatched } : {})
		});
	}
}

async function appendDedicatedComponents(opts: {
	browser: Browser;
	bindings: WiringBinding[];
	compBoards: DesignArtboardSource[];
	views: AnnotatedView[];
	nonvisual?: Set<string>;
}): Promise<void> {
	const { browser, bindings, compBoards, views, nonvisual } = opts;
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
				const measured = await measureBindings(page, compBindings, nonvisual);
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
					...(unmatched.length ? { unmatched } : {})
				});
			} finally {
				await close();
			}
		}
	}
}

function nonvisualSet(plan: z.infer<typeof wiring>): Set<string> {
	return new Set(
		(plan.responsibilities?.ownership ?? []).filter((o) => o.nonvisual).map((o) => o.selector)
	);
}

async function capturePrimaryBoard(opts: {
	page: CropContext['page'];
	plan: z.infer<typeof wiring>;
	measured: MeasureResult;
	viewport: ViewViewport;
	isComp: boolean;
	hasDedicatedCompBoards: boolean;
	compPath?: string;
}): Promise<{ view: AnnotatedView; dims: { width: number; height: number } }> {
	const { page, plan, measured, viewport, isComp, hasDedicatedCompBoards, compPath } = opts;
	let buf = await page.screenshot({ type: 'png', fullPage: true });
	let dims = pngDimensions(buf);
	let offset = { x: 0, y: 0 };
	if (isComp && !hasDedicatedCompBoards && measured.matched.length) {
		const clip = unionClip(measured.matched.map((m) => m.box), dims);
		if (clip) {
			buf = await page.screenshot({ type: 'png', clip, fullPage: true });
			dims = pngDimensions(buf);
			offset = { x: clip.x, y: clip.y };
		}
	}
	const { callouts, unmatched } = buildCalloutLists(plan.bindings, measured, offset);
	return {
		dims,
		view: {
			id: `${isComp ? 'component' : 'page'}-${viewport}`,
			scope: isComp ? 'component' : 'page',
			title: plan.target,
			...(isComp && compPath ? { component: compPath } : {}),
			viewport,
			width: dims.width,
			height: dims.height,
			imageDataUri: toDataUri(buf),
			callouts,
			...(unmatched.length ? { unmatched } : {})
		}
	};
}

async function capturePageAndComponents(browser: Browser, plan: z.infer<typeof wiring>, pageBoards: DesignArtboardSource[], compBoards: DesignArtboardSource[]): Promise<AnnotatedView[]> {
	const views: AnnotatedView[] = [];
	const comps = (plan.components ?? componentMappings(plan)).map((c) => c.component);
	const isComp = plan.kind === 'component';
	const nonvisual = nonvisualSet(plan);
	for (const viewport of VIEWPORT_ORDER) {
		const board = pickArtboardForViewport(pageBoards, viewport);
		if (!board) continue;
		const { page, close } = await openArtboard(browser, board.html, viewportForBoard(board, viewport));
		try {
			const measured = await measureBindings(page, plan.bindings, nonvisual);
			const { view, dims } = await capturePrimaryBoard({ page, plan, measured, viewport, isComp, hasDedicatedCompBoards: compBoards.length > 0, compPath: comps[0] });
			views.push(view);
			if (!isComp) await appendCroppedComponents({ page, bindings: plan.bindings, measured, dims, viewport, compBoards }, comps, views);
		} finally {
			await close();
		}
	}
	await appendDedicatedComponents({ browser, bindings: plan.bindings, compBoards, views, nonvisual });
	return views;
}

export async function captureAnnotatedViews(root: string, input: Record<string, unknown>, plan: z.infer<typeof wiring>): Promise<CaptureOutput> {
	const boards = resolveDesignArtboards(root, input, plan.target);
	if (!boards.length) return { views: [], stateThumbnails: [] };
	const stateBoards = boards.filter((b) => Boolean(b.state));
	const compBoards = boards.filter((b) => !b.state && Boolean(b.component));
	const pageBoards = boards.filter((b) => !b.state && !b.component);
	const chromium = await loadChromium(root);
	const browser = await chromium.launch();
	try {
		const views = await capturePageAndComponents(browser, plan, pageBoards, compBoards);
		const stateThumbnails = await captureStateThumbnails(browser, stateBoards);
		return { views, stateThumbnails };
	} finally {
		await browser.close();
	}
}
