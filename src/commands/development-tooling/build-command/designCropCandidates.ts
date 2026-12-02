// @harness-uid u_kw7hf3onif
import type { Page } from '@playwright/test';
import type { DesignPicture } from './designPlanPictures';
export type CropRect = { x: number; y: number; width: number; height: number };
type ElementBox = CropRect & { text: string; hint: string };
export async function renderedCropBoxes(page: Page) {
	const boxes = await page.evaluate(() => {
		const boxes = [];
		const inView = (r: DOMRect) =>
			[
				r.width >= 3,
				r.height >= 2,
				r.bottom > 0,
				r.right > 0,
				r.y < globalThis.innerHeight,
				r.x < globalThis.innerWidth
			].every(Boolean);
		const visible = (s: CSSStyleDeclaration) => s.visibility !== 'hidden' && s.opacity !== '0';
		const meter = (el: Element, r: DOMRect) =>
			el.matches('progress,meter,[role=progressbar]') ||
			(r.width > 4 * r.height && r.height <= 16 && el.firstElementChild?.hasAttribute('style'))
				? 'progress meter'
				: '';

		for (const el of globalThis.document.body.querySelectorAll('*')) {
			if (el.closest('svg') && el.tagName.toLowerCase() !== 'svg') continue;
			const r = el.getBoundingClientRect();
			if (!inView(r) || !visible(globalThis.getComputedStyle(el))) continue;
			const x = Math.max(0, Math.floor(r.x)),
				y = Math.max(0, Math.floor(r.y));
			const width = Math.min(globalThis.innerWidth, Math.ceil(r.right)) - x,
				height = Math.min(globalThis.innerHeight, Math.ceil(r.bottom)) - y;
			const text = (el.getAttribute('aria-label') ?? el.textContent ?? '')
				.replace(/\s+/g, ' ')
				.trim()
				.slice(0, 150);
			const hint = [
				el.tagName,
				el.getAttribute('role'),
				el.getAttribute('class'),
				el.getAttribute('type'),
				el.getAttribute('placeholder'),
				el.querySelector('[aria-label^="Remove"]') ? 'removable chip' : '',
				meter(el, r)
			]
				.filter(Boolean)
				.join(' ')
				.toLowerCase();
			boxes.push({ x, y, width, height, hint, text });
		}
		return boxes;
	});
	return { boxes, ink: await page.evaluate(renderedText) };
}
function renderedText() {
	const ink: CropRect[] = [];
	const walker = globalThis.document.createTreeWalker(globalThis.document.body, 4);
	for (let child = walker.nextNode(); child; child = walker.nextNode()) {
		const el = child.parentElement;
		if (
			!el ||
			globalThis.getComputedStyle(el).visibility === 'hidden' ||
			!el.getBoundingClientRect().width
		)
			continue;
		if (!child.textContent?.trim()) continue;
		const range = globalThis.document.createRange();
		range.selectNodeContents(child);
		for (const rect of range.getClientRects())
			if (rect.width && rect.height) {
				ink.push({
					x: rect.x + 1,
					y: rect.y + 2,
					width: Math.max(1, rect.width - 2),
					height: Math.max(1, rect.height - 4)
				});
			}
	}
	return ink;
}
const ignore = new Set([
	'the',
	'and',
	'for',
	'list',
	'with',
	'card',
	'part',
	'that',
	'shows',
	'from',
	'when',
	'this',
	'each'
]);
const words = (s: string) =>
	s
		.toLowerCase()
		.split(/[^a-z0-9]+/)
		.filter(Boolean);
const equivalents: Record<string, string[]> = {
	meter: ['track', 'progress', 'bar'],
	progress: ['track', 'meter'],
	badge: ['tag', 'chip', 'pill'],
	tag: ['chip', 'pill', 'badge'],
	chip: ['pchip', 'pill', 'tag'],
	chevron: ['chev', 'arrow'],
	button: ['btn', 'action'],
	toggle: ['switch'],
	checkbox: ['check', 'tick'],
	summary: ['count'],
	avatar: ['person', 'agent'],
	agent: ['pchip', 'avatar', 'person'],
	subtitle: ['meta', 'sub'],
	metadata: ['meta'],
	heading: ['title', 'h1', 'h2', 'h3']
};
function tokenScore(word: string, hint: string[], text: string[]) {
	let score = 0;
	if (hint.includes(word)) score += 4;
	else if (hint.some((h) => h.endsWith(word) && word.length >= 4)) score += 2;
	for (const alias of equivalents[word] ?? []) if (hint.includes(alias)) score += 2;
	if (!ignore.has(word) && text.includes(word)) score += text.length <= 10 ? 2.2 : 0.7;
	return score;
}
function lexical(e: ElementBox, name: string, description: string) {
	const hint = words(e.hint),
		text = words(e.text);
	let score = words(name).reduce((s, word) => s + tokenScore(word, hint, text), 0);
	if (
		e.text.length >= 2 &&
		e.text.length < 64 &&
		description.toLowerCase().includes(e.text.toLowerCase())
	)
		score += 5;
	return score;
}
function proximity(e: CropRect, estimate: CropRect) {
	const dx = (e.x + e.width / 2 - estimate.x - estimate.width / 2) / Math.max(52, estimate.width);
	const dy =
		(e.y + e.height / 2 - estimate.y - estimate.height / 2) / Math.max(44, estimate.height);
	const size =
		Math.abs(Math.log(e.width / estimate.width)) + Math.abs(Math.log(e.height / estimate.height));
	return 5 / (1 + Math.hypot(dx, dy)) + 2 / (1 + size);
}
function framed(e: CropRect, board: CropRect): CropRect {
	const width = Math.min(board.width, Math.max(60, e.width + 8)),
		height = Math.min(board.height, Math.max(32, e.height + 6));
	const x = Math.max(0, Math.min(board.width - width, Math.floor(e.x + (e.width - width) / 2)));
	const y = Math.max(0, Math.min(board.height - height, Math.floor(e.y + (e.height - height) / 2)));
	return { x, y, width, height };
}
function readableFrame(e: ElementBox, board: CropRect, ink: CropRect[]) {
	const padded = framed(e, board);
	const xs = [padded.x, e.x, e.x + e.width - padded.width];
	const ys = [padded.y, e.y, e.y + e.height - padded.height];
	for (const x of xs)
		for (const y of ys) {
			const box = {
				...padded,
				x: Math.max(0, Math.min(x, board.width - padded.width)),
				y: Math.max(0, Math.min(y, board.height - padded.height))
			};
			if (!cutsText(box, ink)) return box;
		}
	const exact = { x: e.x, y: e.y, width: e.width, height: e.height };
	if (e.width >= 24 && e.height >= 12 && !cutsText(exact, ink)) return exact;
	return undefined;
}
export function cropAlternatives(
	layout: Awaited<ReturnType<typeof renderedCropBoxes>>,
	part: { name: string; description: string; picture: DesignPicture },
	board: DesignPicture
) {
	const ranked = layout.boxes
		.map((e) => ({
			e,
			score: lexical(e, part.name, part.description) + proximity(e, part.picture)
		}))
		.sort((a, b) => b.score - a.score);
	const used = new Set<string>(),
		groups = new Map<string, number>(),
		result: CropRect[] = [];
	for (const { e } of ranked) {
		const rect = readableFrame(e, board, layout.ink);
		if (!rect) continue;
		const key = JSON.stringify(rect);
		const count = groups.get(e.hint) ?? 0;
		if (used.has(key) || count >= 3 || rect.width * rect.height > board.width * board.height * 0.9)
			continue;
		used.add(key);
		groups.set(e.hint, count + 1);
		result.push(rect);
		if (result.length === 30) break;
	}
	return result;
}

export function cutsText(crop: CropRect, ink: CropRect[]) {
	return ink.some((t) => {
		const w = Math.min(crop.x + crop.width, t.x + t.width) - Math.max(crop.x, t.x);
		const h = Math.min(crop.y + crop.height, t.y + t.height) - Math.max(crop.y, t.y);
		if (w < 1.5 || h < 1.5) return false;
		return w < t.width - 1.7 || h < t.height - 1.7;
	});
}
