import type { PNG } from 'pngjs';
import type {
	DesignMatchDifferenceItem,
	DesignMatchDomTextItem
} from './factoryRunUiDesignDiff.types';

export function pixelsDiffer(a: PNG, b: PNG, x: number, y: number): boolean {
	if (x >= a.width || y >= a.height || x >= b.width || y >= b.height) return true;
	const i = (y * a.width + x) * 4;
	const j = (y * b.width + x) * 4;
	for (let c = 0; c < 4; c++) {
		if (Math.abs((a.data[i + c] ?? 0) - (b.data[j + c] ?? 0)) > 3) return true;
	}
	return false;
}

export function sizeDifference(refPng: PNG, actPng: PNG): DesignMatchDifferenceItem[] {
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

export function domTextNotes(domTexts?: DesignMatchDomTextItem[]): string[] {
	if (!domTexts?.length) return [];
	const sample = domTexts
		.map((t) => t.text.trim())
		.filter(Boolean)
		.slice(0, 4);
	return sample.length ? [`Rendered text includes: ${sample.map((s) => `"${s}"`).join(', ')}`] : [];
}
