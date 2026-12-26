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

interface CaptureTarget {
	plan: z.infer<typeof wiring>;
	pageBoards: DesignArtboardSource[];
	compBoards: DesignArtboardSource[];
	comps: string[];
	isComp: boolean;
}

export type BrowserProvider = () => Promise<Browser>;

export async function withCaptureBrowser<T>(
	root: string,
	run: (getBrowser: BrowserProvider) => Promise<T>
): Promise<T> {
	let pending: Promise<Browser> | undefined;
	const getBrowser: BrowserProvider = () => {
		pending ??= (async () => {
			const chromium = await loadChromium(root);
			return chromium.launch({ timeout: 30_000 }).catch(() => chromium.launch({ timeout: 30_000 }));
		})();
		return pending;
	};
	try {
		return await run(getBrowser);
	} finally {
		if (pending) await (await pending.catch(() => undefined))?.close();
	}
}

async function captureOneViewport(
	browser: Browser,
	target: CaptureTarget,
	viewport: ViewViewport
): Promise<AnnotatedView[]> {
	const board = pickArtboardForViewport(target.pageBoards, viewport);
	if (!board) return [];
	const { page, close } = await openArtboard(
		browser,
		board.html,
		viewportForBoard(board, viewport)
	);
	try {
		const [measured, obstacles] = await Promise.all([
			measureBindings(page, target.plan.bindings),
			measureTextObstacles(page)
		]);
		const fullBuf = await page.screenshot({ type: 'png', fullPage: true });
		const dims = pngDimensions(fullBuf);
		const lists = buildCalloutLists(target.plan.bindings, measured);
		const views: AnnotatedView[] = [
			buildViewEntry(
				{
					id: `${target.isComp ? 'component' : 'page'}-${viewport}`,
					scope: target.isComp ? 'component' : 'page',
					title: target.plan.target,
					...(target.isComp && target.comps[0] ? { component: target.comps[0] } : {}),
					viewport
				},
				dims,
				toDataUri(fullBuf),
				{ ...lists, obstacles }
			)
		];
		if (!target.isComp) {
			await appendCroppedComponents(
				{
					page,
					bindings: target.plan.bindings,
					measured,
					dims,
					viewport,
					compBoards: target.compBoards,
					obstacles
				},
				target.comps,
				views
			);
		}
		return views;
	} finally {
		await close();
	}
}

async function capturePageAndComponents(
	browser: Browser,
	plan: z.infer<typeof wiring>,
	pageBoards: DesignArtboardSource[],
	compBoards: DesignArtboardSource[]
): Promise<AnnotatedView[]> {
	const target: CaptureTarget = {
		plan,
		pageBoards,
		compBoards,
		comps: (plan.components ?? componentMappings(plan)).map((c) => c.component),
		isComp: plan.kind === 'component'
	};
	const perViewport = await Promise.all(
		VIEWPORT_ORDER.map((viewport) => captureOneViewport(browser, target, viewport))
	);
	const views = perViewport.flat();
	await appendDedicatedComponents(browser, plan.bindings, compBoards, views);
	return views;
}

export async function captureAnnotatedViews(
	root: string,
	input: Record<string, unknown>,
	plan: z.infer<typeof wiring>,
	getBrowser?: BrowserProvider
): Promise<CaptureOutput> {
	const boards = resolveDesignArtboards(root, input, plan.target);
	if (!boards.length) return { views: [], stateThumbnails: [] };
	const stateBoards = boards.filter((b) => Boolean(b.state));
	const compBoards = boards.filter((b) => !b.state && Boolean(b.component));
	const pageBoards = boards.filter((b) => !b.state && !b.component);
	const run = async (open: BrowserProvider) => {
		const browser = await open();
		const [views, stateThumbnails] = await Promise.all([
			capturePageAndComponents(browser, plan, pageBoards, compBoards),
			captureStateThumbnails(browser, stateBoards)
		]);
		return { views, stateThumbnails };
	};
	return getBrowser ? run(getBrowser) : withCaptureBrowser(root, run);
}
