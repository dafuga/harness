// @harness-uid u_kw7hf3onif
import type { Browser, Page } from '@playwright/test';
import { matchesCandidateText } from './uiWiringBoundElement';
import { pngDimensions, toDataUri } from './uiWiringViews';
import type {
	AnnotatedCallout,
	CalloutBox,
	DesignArtboardSource,
	MeasureResult,
	StateThumbnail,
	UnmatchedCallout,
	WiringBinding
} from './uiWiringViews.types';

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

function queryDirectBoxes(
	root: Element,
	items: Array<{ kind: string; selector: string; prop: string }>
): Array<{ box: CalloutBox; text: string } | null> {
	const doc = root.ownerDocument;
	const view = doc.defaultView!;
	return items.map((item) => {
		let el: Element | null = null;
		try {
			el = doc.querySelector(item.selector);
		} catch {
			el = null;
		}
		if (!el || el.getBoundingClientRect().width <= 0) {
			const attr = item.kind === 'field' ? 'data-field' : 'data-action';
			el = doc.querySelector(`[${attr}="${view.CSS.escape(item.prop)}"]`);
		}
		const r = el?.getBoundingClientRect();
		if (!r || r.width <= 0 || r.height <= 0) return null;
		const text = (
			((el as HTMLElement).innerText ||
				el!.getAttribute('aria-label') ||
				el!.getAttribute('title') ||
				el!.getAttribute('placeholder') ||
				'')
		)
			.replace(/\s+/g, ' ')
			.trim()
			.slice(0, 300);
		return {
			text,
			box: {
				x: Math.max(0, Math.round(r.left + view.scrollX)),
				y: Math.max(0, Math.round(r.top + view.scrollY)),
				width: Math.max(1, Math.round(r.width)),
				height: Math.max(1, Math.round(r.height))
			}
		};
	});
}

function collectVisibleCandidates(
	root: Element,
	selector: string
): Array<{ text: string; box: CalloutBox }> {
	const doc = root.ownerDocument;
	const view = doc.defaultView!;
	const out: Array<{ text: string; box: CalloutBox }> = [];
	for (const el of Array.from(doc.querySelectorAll(selector))) {
		const r = el.getBoundingClientRect();
		if (r.width <= 0 || r.height <= 0) continue;
		const text = (
			(el as HTMLElement).innerText ||
			(el.getAttribute('aria-label') ??
				el.getAttribute('title') ??
				el.getAttribute('placeholder') ??
				'')
		)
			.toLowerCase()
			.replace(/[^a-z0-9]+/g, ' ')
			.trim();
		if (!text) continue;
		out.push({
			text,
			box: {
				x: Math.max(0, Math.round(r.left + view.scrollX)),
				y: Math.max(0, Math.round(r.top + view.scrollY)),
				width: Math.max(1, Math.round(r.width)),
				height: Math.max(1, Math.round(r.height))
			}
		});
	}
	return out;
}

function matchCandidateByText(
	candidates: Array<{ text: string; box: CalloutBox }>,
	label: string,
	usedKeys: Set<string>
): { box: CalloutBox; text: string } | null {
	const hits = candidates
		.filter((c) => !usedKeys.has(`${c.box.x},${c.box.y},${c.box.width},${c.box.height}`))
		.filter((c) => matchesCandidateText(c.text, label))
		.sort((a, b) => a.box.width * a.box.height - b.box.width * b.box.height);
	const hit = hits[0];
	if (!hit) return null;
	usedKeys.add(`${hit.box.x},${hit.box.y},${hit.box.width},${hit.box.height}`);
	return hit;
}

export async function measureBindings(
	page: Page,
	bindings: WiringBinding[]
): Promise<MeasureResult> {
	const specs = bindings.map(({ kind, selector, prop }) => ({ kind, selector, prop }));
	const direct = await page.locator(':root').evaluate(queryDirectBoxes, specs);
	const needText = direct.some((hit) => hit === null);
	const actionCand = needText
		? await page.locator(':root').evaluate(collectVisibleCandidates, ACTION_SEL)
		: [];
	const fieldCand = needText
		? await page.locator(':root').evaluate(collectVisibleCandidates, FIELD_SEL)
		: [];
	const usedKeys = new Set(
		direct.filter(Boolean).map((h) => `${h!.box.x},${h!.box.y},${h!.box.width},${h!.box.height}`)
	);
	const matched: MeasureResult['matched'] = [];
	const unmatched: number[] = [];
	bindings.forEach((b, i) => {
		const cand = b.kind === 'field' ? fieldCand : actionCand;
		const hit = direct[i] ?? matchCandidateByText(cand, b.label, usedKeys);
		if (hit) matched.push({ bindingIndex: i, box: hit.box, matchedText: hit.text ? hit.text.slice(0, 300) : undefined });
		else unmatched.push(i);
	});
	return { matched, unmatched };
}

export function buildCalloutLists(
	bindings: WiringBinding[],
	measured: MeasureResult,
	offset = { x: 0, y: 0 }
): { callouts: AnnotatedCallout[]; unmatched: UnmatchedCallout[] } {
	const callouts = measured.matched.map(({ bindingIndex, box, matchedText }, idx) => {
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
			...(matchedText ? { matchedText } : {}),
			missing: b.factory !== 'route' && b.factory !== 'ui-local' && (!b.moduleSha256 || !b.definitionSha256),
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
			missing: b.factory !== 'route' && b.factory !== 'ui-local' && (!b.moduleSha256 || !b.definitionSha256)
		};
	});
	return { callouts, unmatched };
}
