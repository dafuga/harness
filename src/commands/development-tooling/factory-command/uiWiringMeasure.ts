// @harness-uid u_kw7hf3onif
import type { Browser, Page } from '@playwright/test';
import { pngDimensions, toDataUri } from './uiWiringViews';
import type {
	AnnotatedCallout,
	DesignArtboardSource,
	MeasureResult,
	StateThumbnail,
	UnmatchedCallout,
	WiringBinding
} from './uiWiringViews.types';
import {
	collectVisibleCandidates,
	matchCandidateByText,
	queryDirectBoxes
} from './uiWiringMeasureDom';

const ACTION_SEL =
	'button,a,[role="button"],[role="link"],input,select,textarea,summary,.o,.opt,.x,.back';
const FIELD_SEL = 'h1,h2,h3,h4,p,span,div,b,small,label,td,li,time,output,[data-field]';

export async function openArtboard(
	browser: Browser,
	html: string,
	size: { width: number; height: number },
	artboardWidth?: number
): Promise<{ page: Page; close: () => Promise<void> }> {
	const context = await browser.newContext({
		viewport: size,
		deviceScaleFactor: 1,
		javaScriptEnabled: false
	});
	await context.route('**/*', (route) => route.abort());
	const page = await context.newPage();
	await page.setContent(html, { waitUntil: 'load' });
	if (artboardWidth && artboardWidth > size.width) {
		const scale = size.width / artboardWidth;
		await page.addStyleTag({
			content: `html{overflow-x:hidden}body{transform:scale(${scale});transform-origin:top left}`
		});
	}
	return { page, close: () => context.close() };
}

export async function captureStateThumbnails(
	browser: Browser,
	stateBoards: DesignArtboardSource[]
): Promise<StateThumbnail[]> {
	const thumbs: StateThumbnail[] = [];
	const seen = new Set<string>();
	for (const board of stateBoards) {
		if (!board.state || seen.has(board.state)) continue;
		seen.add(board.state);
		const { page, close } = await openArtboard(browser, board.html, { width: 390, height: 260 });
		try {
			const buf = await page.screenshot({ type: 'png', fullPage: false });
			const dims = pngDimensions(buf);
			thumbs.push({
				name: board.state,
				imageDataUri: toDataUri(buf),
				width: dims.width,
				height: dims.height,
				viewport: board.viewport ?? 'phone'
			});
		} finally {
			await close();
		}
	}
	return thumbs;
}

export async function measureBindings(
	page: Page,
	bindings: WiringBinding[]
): Promise<MeasureResult> {
	const specs = bindings.map(({ kind, selector, prop }) => ({ kind, selector, prop }));
	const direct = await page.locator(':root').evaluate(queryDirectBoxes, specs);
	const needText = direct.some((box) => box === null);
	const actionCand = needText
		? await page.locator(':root').evaluate(collectVisibleCandidates, ACTION_SEL)
		: [];
	const fieldCand = needText
		? await page.locator(':root').evaluate(collectVisibleCandidates, FIELD_SEL)
		: [];
	const usedKeys = new Set(
		direct.filter(Boolean).map((b) => `${b!.x},${b!.y},${b!.width},${b!.height}`)
	);
	const matched: MeasureResult['matched'] = [];
	const unmatched: number[] = [];
	bindings.forEach((b, i) => {
		const cand = b.kind === 'field' ? fieldCand : actionCand;
		const box = direct[i] ?? matchCandidateByText(cand, b.label, usedKeys);
		if (box) matched.push({ bindingIndex: i, box });
		else unmatched.push(i);
	});
	return { matched, unmatched };
}

export function buildCalloutLists(
	bindings: WiringBinding[],
	measured: MeasureResult,
	offset = { x: 0, y: 0 }
): { callouts: AnnotatedCallout[]; unmatched: UnmatchedCallout[] } {
	const callouts = measured.matched.map(({ bindingIndex, box }, idx) => {
		const b = bindings[bindingIndex];
		return {
			index: idx + 1,
			kind: b.kind,
			label: b.label,
			selector: b.selector,
			component: b.component,
			prop: b.prop,
			factory: b.factory,
			step: b.step,
			port: b.port,
			...(b.route ? { route: b.route } : {}),
			...(b.apiRequest ? { apiRequest: b.apiRequest } : {}),
			missing: b.factory !== 'route' && (!b.moduleSha256 || !b.definitionSha256),
			box: {
				x: Math.max(0, box.x - offset.x),
				y: Math.max(0, box.y - offset.y),
				width: box.width,
				height: box.height
			}
		};
	});
	const unmatched = measured.unmatched.map((idx) => {
		const b = bindings[idx];
		return {
			kind: b.kind,
			label: b.label,
			selector: b.selector,
			component: b.component,
			prop: b.prop,
			factory: b.factory,
			step: b.step,
			...(b.route ? { route: b.route } : {}),
			...(b.apiRequest ? { apiRequest: b.apiRequest } : {}),
			missing: b.factory !== 'route' && (!b.moduleSha256 || !b.definitionSha256)
		};
	});
	return { callouts, unmatched };
}
