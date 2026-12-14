import sharp from 'sharp';
import { THUMB_H, THUMB_W } from './collect-part-previews.types';

export interface FactoryThumbStep {
	id: string;
	kind?: string;
}

export interface FactoryThumbLayout {
	svg: string;
	boxCount: number;
	remainingCount: number;
	minFontSizePx: number;
}

const escapeXml = (s: string) =>
	s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const clipLabel = (s: string, max = 38) => (s.length > max ? `${s.slice(0, max - 1)}…` : s);

/**
 * Render a readable 480x360 list-card SVG for a factory directly from its plan steps:
 * - <= 5 steps: renders all steps as whole boxes (complete)
 * - > 5 steps: renders the first 4 steps as whole boxes + "+ N more steps" below
 * Every text label is >= 11px in the 480x360 output; never cuts through a box.
 */
export function buildFactoryCardThumbSvg(
	factoryName: string,
	steps: readonly FactoryThumbStep[]
): FactoryThumbLayout {
	const total = steps.length;
	const showAll = total <= 5;
	const visible = showAll ? steps : steps.slice(0, 4);
	const remainingCount = showAll ? 0 : total - visible.length;
	const boxCount = visible.length;

	const titleFont = 14;
	const nameFont = boxCount === 5 ? 12 : 13;
	const kindFont = 11;
	const moreFont = 12;
	const minFontSizePx = Math.min(titleFont, nameFont, kindFont, moreFont);

	const padX = 24;
	const boxW = THUMB_W - padX * 2;
	const boxH = boxCount === 5 ? 46 : 52;
	const gapY = boxCount === 5 ? 14 : 18;
	const titleY = 26;
	const startY = 40;

	const parts: string[] = [
		`<svg xmlns="http://www.w3.org/2000/svg" width="${THUMB_W}" height="${THUMB_H}" viewBox="0 0 ${THUMB_W} ${THUMB_H}">`,
		`<rect width="${THUMB_W}" height="${THUMB_H}" fill="#FAF7F2"/>`,
		`<text x="${padX}" y="${titleY}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" font-size="${titleFont}" font-weight="700" fill="#18181B">${escapeXml(clipLabel(`${factoryName} factory line`, 44))}</text>`
	];

	visible.forEach((step, idx) => {
		const y = startY + idx * (boxH + gapY);
		const label = clipLabel(step.id, 42);
		const kind = (step.kind ?? 'code').toUpperCase();
		const nameY = y + (boxCount === 5 ? 19 : 21);
		const kindY = y + (boxCount === 5 ? 36 : 39);
		parts.push(
			`<g data-step-box="${idx}">`,
			`<rect x="${padX}" y="${y}" width="${boxW}" height="${boxH}" rx="9" fill="#FFFFFF" stroke="#3F3F46" stroke-width="1.2"/>`,
			`<text x="${padX + 14}" y="${nameY}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" font-size="${nameFont}" font-weight="600" fill="#18181B">${escapeXml(label)}</text>`,
			`<text x="${padX + 14}" y="${kindY}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" font-size="${kindFont}" font-weight="500" fill="#52525B">${escapeXml(kind)}</text>`,
			`</g>`
		);
		if (idx < visible.length - 1 || remainingCount > 0) {
			const cx = THUMB_W / 2;
			const ay1 = y + boxH;
			const ay2 = ay1 + (idx < visible.length - 1 ? gapY - 3 : 12);
			parts.push(
				`<line x1="${cx}" y1="${ay1}" x2="${cx}" y2="${ay2}" stroke="#71717A" stroke-width="1.2"/>`,
				`<polygon points="${cx - 4},${ay2 - 2} ${cx + 4},${ay2 - 2} ${cx},${ay2 + 3}" fill="#71717A"/>`
			);
		}
	});

	if (remainingCount > 0) {
		const lastBottom = startY + visible.length * boxH + (visible.length - 1) * gapY;
		const moreY = Math.min(THUMB_H - 12, lastBottom + 30);
		const moreText = `+ ${remainingCount} more ${remainingCount === 1 ? 'step' : 'steps'}`;
		parts.push(
			`<text data-remaining-steps="${remainingCount}" x="${THUMB_W / 2}" y="${moreY}" text-anchor="middle" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif" font-size="${moreFont}" font-weight="600" fill="#52525B">${escapeXml(moreText)}</text>`
		);
	}

	parts.push('</svg>');
	return { svg: parts.join(''), boxCount, remainingCount, minFontSizePx };
}

export async function renderFactoryCardThumbWebp(
	factoryName: string,
	steps: readonly FactoryThumbStep[]
): Promise<{ webp: Buffer; layout: FactoryThumbLayout }> {
	const layout = buildFactoryCardThumbSvg(factoryName, steps);
	const webp = await sharp(Buffer.from(layout.svg, 'utf8')).webp({ quality: 88 }).toBuffer();
	return { webp, layout };
}
