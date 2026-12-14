import { captureViewportPng, SENSITIVE_SELECTOR } from './feedbackCapturePage';
import { cropScreenshot } from './feedbackCropScreenshot';

export interface Point {
	x: number;
	y: number;
}
export interface Pick extends Point {
	width: number;
	height: number;
	target: string;
	text: string;
}

const ignored = '[data-feedback-ignore]';
const controls = 'a, button, input, textarea, select, label, [role="button"]';

function describe(node: Element) {
	const target = node.getAttribute('role') || node.localName;
	if (
		node.closest(SENSITIVE_SELECTOR) ||
		node.querySelector(SENSITIVE_SELECTOR) ||
		node.matches('input,textarea,select,[contenteditable]') ||
		node.closest('[contenteditable]')
	)
		return { target: 'Private field', text: '' };
	const text = (node.getAttribute('aria-label') || (node as HTMLElement).innerText || '')
		.trim()
		.replace(/\s+/g, ' ')
		.slice(0, 240);
	return { target: target.slice(0, 100), text };
}

export function elementPick(node: Element): Pick {
	const box = node.getBoundingClientRect();
	const x = Math.max(0, box.left),
		y = Math.max(0, box.top);
	return {
		x,
		y,
		width: Math.min(innerWidth, box.right) - x,
		height: Math.min(innerHeight, box.bottom) - y,
		...describe(node)
	};
}

export function pointerPick({ x, y }: Point, from?: Point): Pick | undefined {
	if (from && Math.hypot(x - from.x, y - from.y) >= 6) {
		x = Math.max(0, Math.min(x, innerWidth));
		y = Math.max(0, Math.min(y, innerHeight));
		const width = Math.max(1, Math.abs(x - from.x)),
			height = Math.max(1, Math.abs(y - from.y));
		const left = Math.min(x, from.x),
			top = Math.min(y, from.y);
		const center = hit(left + width / 2, top + height / 2);
		return {
			x: left,
			y: top,
			width,
			height,
			target: 'Area',
			text: center ? describe(center).text : ''
		};
	}
	const node = hit(x, y);
	return node && elementPick(node);
}

function hit(x: number, y: number) {
	const node = document.elementsFromPoint(x, y).find((el) => !el.closest(ignored));
	return node?.closest(controls) ?? node;
}

export function choices() {
	return Array.from(document.querySelectorAll(controls + ', h1,h2,h3,p,li,td,[tabindex]'))
		.filter((node) => !node.closest(ignored))
		.map(elementPick)
		.filter((pick) => pick.width > 0 && pick.height > 0);
}

export async function picture(box: Pick) {
	const { dataUrl, width, height } = await captureViewportPng();
	const crop = await cropScreenshot(dataUrl, {
		x: box.x / width,
		y: box.y / height,
		width: box.width / width,
		height: box.height / height
	});
	const img = new Image();
	img.src = crop;
	await img.decode();
	const canvas = document.createElement('canvas');
	for (
		let scale = Math.min(1, 1600 / Math.max(img.width, img.height));
		scale > 0.02;
		scale *= 0.78
	) {
		canvas.width = Math.max(1, Math.round(img.width * scale));
		canvas.height = Math.max(1, Math.round(img.height * scale));
		const ctx = canvas.getContext('2d');
		if (!ctx) break;
		ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
		const url = canvas.toDataURL('image/png');
		if (url.length <= 48000) return url;
	}
	throw new Error('Crop unavailable');
}

export function noteTop(pick: Pick, available: number) {
	const below = pick.y + pick.height + 12;
	return Math.max(12, Math.min(available - 310, below <= available - 310 ? below : pick.y - 310));
}
