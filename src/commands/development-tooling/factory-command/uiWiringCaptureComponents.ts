// @harness-uid u_kw7hf3onif
import type { z } from 'zod';
import { componentMappings, type wiring } from './uiWiringPlan';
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
	for (const comp of comps.filter(isChildComponent)) {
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

export function isChildComponent(path: string) {
	return !path.includes('/pages/');
}

export function componentSheets(plan: z.infer<typeof wiring>) {
	if (plan.kind !== 'page') return [];
	return componentMappings(plan)
		.filter(({ component }) => isChildComponent(component))
		.map((summary, index) => {
			const component = summary.component;
			const title = componentTitle(component);
			const bindings = plan.bindings.filter((b) => b.component === component);
			const views = plan.views?.filter(
				(view) => view.scope === 'component' && view.component === component
			);
			const sheet: z.infer<typeof wiring> = {
				version: 1,
				kind: 'component',
				target: title,
				model: plan.model,
				components: [summary],
				bindings,
				views,
				inventory: plan.inventory.filter((item) =>
					bindings.some((b) => b.kind === item.kind && b.selector === item.selector)
				),
				states: plan.states,
				issues: [
					'Review this component separately. States describe the parent page ' + plan.target + '.',
					...(!views?.length ? ['No component preview available.'] : [])
				]
			};
			return { component, path: `components/${index + 1}-${title}.html`, sheet };
		});
}
