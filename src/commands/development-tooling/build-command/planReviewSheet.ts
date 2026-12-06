// @harness-uid u_kw7hf3onif
import { pngBytes } from './part-tester/pngBytes';
import { pngPixels } from './part-tester/pngPixels';
import { planReviewThumbnail } from './planReviewThumbnail';
import { drawText, fillRect, strokeRect, textWidth } from './planReviewSheetFont';
import type { Rgba, SheetCanvas, SheetPart, SheetRect } from './planReviewSheet.types';
import type { PlanPartAction, PlanPartGroup } from './planReviewTable.types';

const MARGIN = 12;
const GAP = 10;
const COLUMNS = 3;
const CARD_W = 200;
const CARD_H = 140;
const HEADER_H = 38;
const SECTION_H = 24;
const SHEET_W = MARGIN * 2 + CARD_W * COLUMNS + GAP * (COLUMNS - 1);

const GROUPS: readonly { key: PlanPartGroup; heading: string }[] = [
	{ key: 'page part', heading: 'PAGE PARTS' },
	{ key: 'shared', heading: 'SHARED' },
	{ key: 'layout', heading: 'LAYOUT' }
];

const COLOURS = {
	bg: [248, 250, 252, 255] as Rgba,
	card: [255, 255, 255, 255] as Rgba,
	border: [203, 213, 225, 255] as Rgba,
	frame: [241, 245, 249, 255] as Rgba,
	frameBorder: [226, 232, 240, 255] as Rgba,
	ink: [15, 23, 42, 255] as Rgba,
	muted: [100, 116, 139, 255] as Rgba
};

const GROUP_BADGE: Record<PlanPartGroup, { bg: Rgba; fg: Rgba }> = {
	'page part': { bg: [219, 234, 254, 255], fg: [30, 64, 175, 255] },
	shared: { bg: [237, 233, 254, 255], fg: [91, 33, 182, 255] },
	layout: { bg: [204, 251, 241, 255], fg: [17, 94, 89, 255] }
};

const ACTION_BADGE: Record<PlanPartAction, { bg: Rgba; fg: Rgba }> = {
	NEW: { bg: [220, 252, 231, 255], fg: [22, 101, 52, 255] },
	adapt: { bg: [254, 243, 199, 255], fg: [146, 64, 14, 255] },
	reuse: { bg: [241, 245, 249, 255], fg: [51, 65, 85, 255] }
};

const FALLBACK_BADGE: { bg: Rgba; fg: Rgba } = {
	bg: [241, 245, 249, 255],
	fg: [51, 65, 85, 255]
};

/** Pure: render one parts sheet PNG grouped `page -> shared -> layout`, or undefined when empty. */
export function renderPartsSheet(
	planName: string,
	parts: readonly SheetPart[]
): Buffer | undefined {
	if (!parts.length) return undefined;
	const sections = GROUPS.map((group) => ({
		...group,
		items: parts.filter((part) => part.group === group.key)
	})).filter((section) => section.items.length > 0);
	const height = sheetHeight(sections);
	const canvas: SheetCanvas = {
		width: SHEET_W,
		height,
		data: new Uint8Array(SHEET_W * height * 4)
	};
	fillRect(canvas, { x: 0, y: 0, width: SHEET_W, height }, COLOURS.bg);
	drawHeader(canvas, planName, parts.length);
	let y = HEADER_H + MARGIN;
	for (const section of sections) y = drawSection(canvas, section, y);
	return pngBytes(canvas);
}

function sheetHeight(sections: readonly { items: readonly SheetPart[] }[]) {
	let height = HEADER_H + MARGIN;
	for (const section of sections) {
		const rows = Math.ceil(section.items.length / COLUMNS);
		height += SECTION_H + rows * CARD_H + Math.max(0, rows - 1) * GAP + MARGIN;
	}
	return height;
}

function drawHeader(canvas: SheetCanvas, planName: string, count: number) {
	fillRect(canvas, { x: 0, y: 0, width: SHEET_W, height: HEADER_H }, COLOURS.card);
	fillRect(canvas, { x: 0, y: HEADER_H - 1, width: SHEET_W, height: 1 }, COLOURS.border);
	drawText(
		canvas,
		`PARTS SHEET: ${planName} (${count})`,
		{ x: MARGIN, y: 15 },
		{ colour: COLOURS.ink, scale: 2, maxWidth: SHEET_W - MARGIN * 2 }
	);
}

function drawSection(
	canvas: SheetCanvas,
	section: { heading: string; items: readonly SheetPart[] },
	top: number
) {
	const label = `${section.heading} (${section.items.length})`;
	drawText(canvas, label, { x: MARGIN, y: top + 6 }, { colour: COLOURS.muted, scale: 1 });
	const lineX = MARGIN + textWidth(label, 1) + 10;
	fillRect(
		canvas,
		{ x: lineX, y: top + 9, width: Math.max(0, SHEET_W - MARGIN - lineX), height: 1 },
		COLOURS.border
	);
	const gridTop = top + SECTION_H;
	for (const [index, part] of section.items.entries()) {
		const col = index % COLUMNS;
		const row = Math.floor(index / COLUMNS);
		drawCard(canvas, part, {
			x: MARGIN + col * (CARD_W + GAP),
			y: gridTop + row * (CARD_H + GAP),
			width: CARD_W,
			height: CARD_H
		});
	}
	const rows = Math.ceil(section.items.length / COLUMNS);
	return gridTop + rows * CARD_H + Math.max(0, rows - 1) * GAP + MARGIN;
}

function drawBadge(
	canvas: SheetCanvas,
	text: string | undefined,
	origin: { x: number; y: number },
	palette: { bg: Rgba; fg: Rgba } | undefined
) {
	const label = text?.trim() ? text : 'unknown';
	const colours = palette ?? FALLBACK_BADGE;
	const padX = 5;
	const width = textWidth(label, 1) + padX * 2;
	fillRect(canvas, { x: origin.x, y: origin.y, width, height: 15 }, colours.bg);
	drawText(
		canvas,
		label,
		{ x: origin.x + padX, y: origin.y + 4 },
		{ colour: colours.fg, scale: 1 }
	);
	return origin.x + width + 6;
}

function drawCard(canvas: SheetCanvas, part: SheetPart, rect: SheetRect) {
	fillRect(canvas, rect, COLOURS.card);
	strokeRect(canvas, rect, COLOURS.border);
	drawText(
		canvas,
		part.name,
		{ x: rect.x + 8, y: rect.y + 8 },
		{ colour: COLOURS.ink, scale: 1, maxWidth: rect.width - 16 }
	);
	const nextX = drawBadge(
		canvas,
		part.group,
		{ x: rect.x + 8, y: rect.y + 22 },
		GROUP_BADGE[part.group] ?? FALLBACK_BADGE
	);
	drawBadge(
		canvas,
		part.action,
		{ x: nextX, y: rect.y + 22 },
		ACTION_BADGE[part.action] ?? FALLBACK_BADGE
	);
	const frame: SheetRect = {
		x: rect.x + 8,
		y: rect.y + 44,
		width: rect.width - 16,
		height: rect.height - 52
	};
	fillRect(canvas, frame, COLOURS.frame);
	strokeRect(canvas, frame, COLOURS.frameBorder);
	drawCrop(canvas, part.crop, frame);
}

function drawCrop(canvas: SheetCanvas, crop: Buffer | undefined, frame: SheetRect) {
	const innerW = frame.width - 8;
	const innerH = frame.height - 8;
	const decoded = decodeFitted(crop, innerW, innerH);
	if (!decoded) {
		const label = 'NO CROP';
		const x = frame.x + Math.floor((frame.width - textWidth(label, 1)) / 2);
		const y = frame.y + Math.floor((frame.height - 7) / 2);
		drawText(canvas, label, { x, y }, { colour: COLOURS.muted, scale: 1 });
		return;
	}
	const offsetX = frame.x + Math.floor((frame.width - decoded.width) / 2);
	const offsetY = frame.y + Math.floor((frame.height - decoded.height) / 2);
	blit(canvas, decoded, offsetX, offsetY);
}

function decodeFitted(crop: Buffer | undefined, maxW: number, maxH: number) {
	if (!crop) return undefined;
	try {
		return pngPixels(planReviewThumbnail(crop, maxW, maxH));
	} catch {
		return undefined;
	}
}

function blit(canvas: SheetCanvas, src: SheetCanvas, left: number, top: number) {
	for (let y = 0; y < src.height; y++) {
		const dstY = top + y;
		if (dstY < 0 || dstY >= canvas.height) continue;
		for (let x = 0; x < src.width; x++) {
			const dstX = left + x;
			if (dstX < 0 || dstX >= canvas.width) continue;
			blendPixel(canvas, (dstY * canvas.width + dstX) * 4, src.data, (y * src.width + x) * 4);
		}
	}
}

function blendPixel(canvas: SheetCanvas, dst: number, src: Uint8Array, pos: number) {
	const alpha = src[pos + 3];
	if (alpha === 0) return;
	if (alpha === 255) {
		canvas.data.set(src.subarray(pos, pos + 4), dst);
		return;
	}
	const inv = 255 - alpha;
	canvas.data[dst] = Math.round((src[pos] * alpha + canvas.data[dst] * inv) / 255);
	canvas.data[dst + 1] = Math.round((src[pos + 1] * alpha + canvas.data[dst + 1] * inv) / 255);
	canvas.data[dst + 2] = Math.round((src[pos + 2] * alpha + canvas.data[dst + 2] * inv) / 255);
	canvas.data[dst + 3] = 255;
}
