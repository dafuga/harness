// @harness-uid u_kw7hf3onif
import type { Browser, Page } from '@playwright/test';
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
): Array<CalloutBox | null> {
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
			const attr = item.kind === 'action' ? 'data-action' : 'data-field';
			el = doc.querySelector(`[${attr}="${view.CSS.escape(item.prop)}"]`);
		}
		const r = el?.getBoundingClientRect();
		if (!r || r.width <= 0 || r.height <= 0) return null;
		return {
			x: Math.max(0, Math.round(r.left + view.scrollX)),
			y: Math.max(0, Math.round(r.top + view.scrollY)),
			width: Math.max(1, Math.round(r.width)),
			height: Math.max(1, Math.round(r.height))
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
): CalloutBox | null {
	const needle = label
		.toLowerCase()
		.replace(/[^a-z0-9]+/g, ' ')
		.trim();
	if (needle.length < 3) return null;
	const hits = candidates
		.filter((c) => !usedKeys.has(`${c.box.x},${c.box.y},${c.box.width},${c.box.height}`))
		.filter((c) => {
			if (c.text === needle) return true;
			if (c.text.length >= 3 && c.text.includes(needle)) return true;
			return c.text.length >= Math.max(4, Math.ceil(needle.length * 0.6)) && needle.includes(c.text);
		})
		.sort((a, b) => a.box.width * a.box.height - b.box.width * b.box.height);
	const hit = hits[0];
	if (!hit) return null;
	usedKeys.add(`${hit.box.x},${hit.box.y},${hit.box.width},${hit.box.height}`);
	return hit.box;
}

export async function measureBindings(
	page: Page,
	bindings: WiringBinding[],
	nonvisualSelectors?: Set<string>
): Promise<MeasureResult> {
	const specs = bindings.map(({ kind, selector, prop }) => ({ kind, selector, prop }));
	const direct = await page.locator(':root').evaluate(queryDirectBoxes, specs);
	const needText = direct.some(
		(box, i) => box === null && !nonvisualSelectors?.has(bindings[i].selector)
	);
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
		if (nonvisualSelectors?.has(b.selector)) {
			unmatched.push(i);
			return;
		}
		const cand = b.kind === 'action' ? actionCand : fieldCand;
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
			missing: !b.moduleSha256 || !b.definitionSha256,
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
			missing: !b.moduleSha256 || !b.definitionSha256
		};
	});
	return { callouts, unmatched };
}
