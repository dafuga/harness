// @harness-uid u_kw7hf3onif
import type { PNG } from 'pngjs';
import type {
	DesignMatchDifferenceItem,
	DesignMatchDomTextItem
} from './factoryRunUiDesignDiff.types';

const GRID_ROWS = 4;
const GRID_COLS = 3;
const ROW_LABELS = ['top', 'upper-mid', 'lower-mid', 'bottom'] as const;
const COL_LABELS = ['left', 'center', 'right'] as const;

interface BgColor {
	r: number;
	g: number;
	b: number;
}

function sampleBg(png: PNG): BgColor {
	const corners = [0, png.width - 1, (png.height - 1) * png.width, png.width * png.height - 1];
	let r = 0;
	let g = 0;
	let b = 0;
	for (const idx of corners) {
		const o = Math.max(0, Math.min(png.data.length - 4, idx * 4));
		r += png.data[o] ?? 0;
		g += png.data[o + 1] ?? 0;
		b += png.data[o + 2] ?? 0;
	}
	return { r: r / 4, g: g / 4, b: b / 4 };
}

function isForeground(png: PNG, x: number, y: number, bg: BgColor): boolean {
	if (x < 0 || y < 0 || x >= png.width || y >= png.height) return false;
	const o = (y * png.width + x) * 4;
	const dr = Math.abs((png.data[o] ?? 0) - bg.r);
	const dg = Math.abs((png.data[o + 1] ?? 0) - bg.g);
	const db = Math.abs((png.data[o + 2] ?? 0) - bg.b);
	return dr + dg + db > 36;
}

function rowSignature(png: PNG, bg: BgColor): Float64Array {
	const sig = new Float64Array(png.height);
	const step = Math.max(1, Math.floor(png.width / 80));
	for (let y = 0; y < png.height; y++) {
		let hits = 0;
		let count = 0;
		for (let x = 0; x < png.width; x += step) {
			if (isForeground(png, x, y, bg)) hits++;
			count++;
		}
		sig[y] = count > 0 ? hits / count : 0;
	}
	return sig;
}

function detectVerticalShift(refPng: PNG, actPng: PNG, bg: BgColor): DesignMatchDifferenceItem[] {
	const refSig = rowSignature(refPng, bg);
	const actSig = rowSignature(actPng, bg);
	const len = Math.min(refSig.length, actSig.length);
	if (len < 64) return [];
	let bestShift = 0;
	let bestScore = Infinity;
	let zeroScore = 0;
	for (let shift = -48; shift <= 48; shift += 2) {
		let err = 0;
		let n = 0;
		for (let y = 48; y < len - 48; y++) {
			err += Math.abs(actSig[y + shift] - refSig[y]);
			n++;
		}
		const avg = n > 0 ? err / n : Infinity;
		if (shift === 0) zeroScore = avg;
		if (avg < bestScore) {
			bestScore = avg;
			bestShift = shift;
		}
	}
	if (Math.abs(bestShift) < 4 || zeroScore - bestScore < 0.035) return [];
	const dir = bestShift > 0 ? 'down' : 'up';
	return [
		{
			category: 'spacing',
			region: 'vertical-flow',
			summary: `Spacing/offset: content shifted ~${Math.abs(bestShift)}px ${dir} vs prototype`,
			pixelSharePct: Number(((zeroScore - bestScore) * 100).toFixed(1))
		}
	];
}

function cellBounds(width: number, height: number, row: number, col: number) {
	const x0 = Math.floor((col * width) / GRID_COLS);
	const x1 = Math.floor(((col + 1) * width) / GRID_COLS);
	const y0 = Math.floor((row * height) / GRID_ROWS);
	const y1 = Math.floor(((row + 1) * height) / GRID_ROWS);
	return { x0, x1, y0, y1 };
}

function classifyCell(
	counts: { refFg: number; actFg: number; diff: number; total: number },
	box: { x0: number; x1: number; y0: number; y1: number; label: string }
): DesignMatchDifferenceItem | null {
	const { refFg, actFg, diff, total } = counts;
	if (!total || diff / total < 0.03) return null;
	const pct = Number(((diff * 100) / total).toFixed(1));
	const coords = `${box.label} (x=${box.x0}..${box.x1}, y=${box.y0}..${box.y1})`;
	if (refFg > total * 0.04 && actFg < refFg * 0.45) {
		return {
			category: 'missing',
			region: box.label,
			summary: `Missing element in ${coords}: prototype has content here (${pct}% diff)`,
			pixelSharePct: pct
		};
	}
	if (actFg > total * 0.04 && refFg < actFg * 0.45) {
		return {
			category: 'extra',
			region: box.label,
			summary: `Extra element in ${coords}: rendered adds content absent in prototype (${pct}% diff)`,
			pixelSharePct: pct
		};
	}
	return {
		category: 'text',
		region: box.label,
		summary: `Text/styling differs in ${coords} (${pct}% of region pixels)`,
		pixelSharePct: pct
	};
}

function analyzeCell(
	refPng: PNG,
	actPng: PNG,
	bg: BgColor,
	box: { x0: number; x1: number; y0: number; y1: number; label: string }
): DesignMatchDifferenceItem | null {
	let refFg = 0;
	let actFg = 0;
	let diff = 0;
	let total = 0;
	for (let y = box.y0; y < box.y1; y += 2) {
		for (let x = box.x0; x < box.x1; x += 2) {
			total++;
			if (isForeground(refPng, x, y, bg)) refFg++;
			if (isForeground(actPng, x, y, bg)) actFg++;
			if (pixelsDiffer(refPng, actPng, x, y)) diff++;
		}
	}
	return classifyCell({ refFg, actFg, diff, total }, box);
}

function pixelsDiffer(a: PNG, b: PNG, x: number, y: number): boolean {
	if (x >= a.width || y >= a.height || x >= b.width || y >= b.height) return true;
	const i = (y * a.width + x) * 4;
	const j = (y * b.width + x) * 4;
	for (let c = 0; c < 4; c++) {
		if (Math.abs((a.data[i + c] ?? 0) - (b.data[j + c] ?? 0)) > 3) return true;
	}
	return false;
}

function sizeDifference(refPng: PNG, actPng: PNG): DesignMatchDifferenceItem[] {
	if (refPng.width === actPng.width && refPng.height === actPng.height) return [];
	const dw = actPng.width - refPng.width;
	const dh = actPng.height - refPng.height;
	const parts: string[] = [];
	if (dw !== 0) parts.push(`${dw > 0 ? '+' : ''}${dw}px width`);
	if (dh !== 0) parts.push(`${dh > 0 ? '+' : ''}${dh}px height`);
	return [
		{
			category: 'size',
			region: 'frame',
			summary: `Size mismatch: rendered ${actPng.width}x${actPng.height} vs prototype ${refPng.width}x${refPng.height} (${parts.join(', ')})`,
			pixelSharePct: 100
		}
	];
}

function domTextNotes(domTexts?: DesignMatchDomTextItem[]): string[] {
	if (!domTexts?.length) return [];
	const sample = domTexts
		.map((t) => t.text.trim())
		.filter(Boolean)
		.slice(0, 4);
	return sample.length ? [`Rendered text includes: ${sample.map((s) => `"${s}"`).join(', ')}`] : [];
}

/**
 * Produces a short, structured text summary of the biggest visual differences between
 * an approved prototype crop and a rendered candidate screenshot.
 */
export function summarizeDesignDifferences(
	refPng: PNG,
	actPng: PNG,
	matchPercent: number,
	domTexts?: DesignMatchDomTextItem[]
): { summary: string; differences: DesignMatchDifferenceItem[] } {
	if (matchPercent >= 100) {
		return { summary: 'Exact match with approved prototype crop (100%).', differences: [] };
	}
	const bg = sampleBg(refPng);
	const width = Math.max(refPng.width, actPng.width);
	const height = Math.max(refPng.height, actPng.height);
	const items: DesignMatchDifferenceItem[] = [
		...sizeDifference(refPng, actPng),
		...detectVerticalShift(refPng, actPng, bg)
	];
	for (let r = 0; r < GRID_ROWS; r++) {
		for (let c = 0; c < GRID_COLS; c++) {
			const box = cellBounds(width, height, r, c);
			const found = analyzeCell(refPng, actPng, bg, {
				...box,
				label: `${ROW_LABELS[r]}-${COL_LABELS[c]}`
			});
			if (found) items.push(found);
		}
	}
	items.sort((a, b) => b.pixelSharePct - a.pixelSharePct);
	const top = items.slice(0, 4);
	const lines = top.map((item) => item.summary);
	if (!lines.length) {
		lines.push(`Subtle color/anti-aliasing drift (${(100 - matchPercent).toFixed(2)}% of pixels).`);
	}
	lines.push(...domTextNotes(domTexts));
	return { summary: lines.join('; '), differences: top };
}
