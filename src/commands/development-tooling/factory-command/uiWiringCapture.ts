// @harness-uid u_kw7hf3onif
import type { Browser } from '@playwright/test';
import type { z } from 'zod';
import { loadChromium } from '../../../services/planning-collaboration/design-canvas-service/loadChromium';
import { pickArtboardForViewport, resolveDesignArtboards } from './uiWiringArtboards';
import {
	appendCroppedComponents,
	appendDedicatedComponents,
	viewportForBoard
} from './uiWiringCaptureComponents';
import {
	buildCalloutLists,
	captureStateThumbnails,
	measureBindings,
	openArtboard
} from './uiWiringMeasure';
import { measureTextObstacles } from './uiWiringPlacement';
import { componentMappings, type wiring } from './uiWiringPlan';
import { pngDimensions, toDataUri, VIEWPORT_ORDER } from './uiWiringViews';
import type {
	AnnotatedView,
	CaptureOutput,
	DesignArtboardSource,
	ViewViewport
} from './uiWiringViews.types';

function buildViewEntry(
	meta: {
		id: string;
		scope: 'page' | 'component';
		title: string;
		component?: string;
		viewport: ViewViewport;
	},
	dims: { width: number; height: number },
	imageDataUri: string,
	extras: Pick<AnnotatedView, 'callouts' | 'unmatched' | 'obstacles'>
): AnnotatedView {
	return {
		...meta,
		width: dims.width,
		height: dims.height,
		imageDataUri,
		callouts: extras.callouts,
		...(extras.unmatched?.length ? { unmatched: extras.unmatched } : {}),
		...(extras.obstacles?.length ? { obstacles: extras.obstacles } : {})
	};
}

async function capturePageAndComponents(
	browser: Browser,
	plan: z.infer<typeof wiring>,
	pageBoards: DesignArtboardSource[],
	compBoards: DesignArtboardSource[]
): Promise<AnnotatedView[]> {
	const views: AnnotatedView[] = [];
	const comps = (plan.components ?? componentMappings(plan)).map((c) => c.component);
	const isComp = plan.kind === 'component';
	for (const viewport of VIEWPORT_ORDER) {
		const board = pickArtboardForViewport(pageBoards, viewport);
		if (!board) continue;
		const { page, close } = await openArtboard(
			browser,
			board.html,
			viewportForBoard(board, viewport)
		);
		try {
			const measured = await measureBindings(page, plan.bindings);
			const obstacles = await measureTextObstacles(page);
			const fullBuf = await page.screenshot({ type: 'png', fullPage: true });
			const dims = pngDimensions(fullBuf);
			const lists = buildCalloutLists(plan.bindings, measured);
			const meta: {
				id: string;
				scope: 'page' | 'component';
				title: string;
				component?: string;
				viewport: ViewViewport;
			} = {
				id: `${isComp ? 'component' : 'page'}-${viewport}`,
				scope: isComp ? 'component' : 'page',
				title: plan.target,
				...(isComp && comps[0] ? { component: comps[0] } : {}),
				viewport
			};
			views.push(buildViewEntry(meta, dims, toDataUri(fullBuf), { ...lists, obstacles }));
			if (!isComp) {
				await appendCroppedComponents(
					{ page, bindings: plan.bindings, measured, dims, viewport, compBoards, obstacles },
					comps,
					views
				);
			}
		} finally {
			await close();
		}
	}
	await appendDedicatedComponents(browser, plan.bindings, compBoards, views);
	return views;
}

export async function captureAnnotatedViews(
	root: string,
	input: Record<string, unknown>,
	plan: z.infer<typeof wiring>
): Promise<CaptureOutput> {
	const boards = resolveDesignArtboards(root, input, plan.target);
	if (!boards.length) return { views: [], stateThumbnails: [] };
	const stateBoards = boards.filter((b) => Boolean(b.state));
	const compBoards = boards.filter((b) => !b.state && Boolean(b.component));
	const pageBoards = boards.filter((b) => !b.state && !b.component);
	const chromium = await loadChromium(root);
	const browser = await chromium
		.launch({ timeout: 30_000 })
		.catch(() => chromium.launch({ timeout: 30_000 }));
	try {
		const views = await capturePageAndComponents(browser, plan, pageBoards, compBoards);
		const stateThumbnails = await captureStateThumbnails(browser, stateBoards);
		return { views, stateThumbnails };
	} finally {
		await browser.close();
	}
}
