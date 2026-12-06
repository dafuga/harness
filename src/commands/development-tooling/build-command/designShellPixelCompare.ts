// @harness-uid u_kw7hf3onif
import type { Page } from '@playwright/test';
import type { ArtboardSize } from '../../../../packages/reports/src/utils/planning-collaboration/designCanvas.types';
import type { TopHeaderBox } from './designSelfCheckDefects.types';

export interface RegionMetrics {
	shellDiff: number;
	headerMatch: number;
	dominantRgb: string;
	expectedRgb: string;
}

/** Measure pixel-wise difference in the shell chrome region and canvas match in the top header bar. */
export function compareShellRegions(
	page: Page,
	drawnPng: Buffer,
	canonicalPng: Buffer,
	boxes: { size: ArtboardSize; shellBox: TopHeaderBox; headerBox: TopHeaderBox }
): Promise<RegionMetrics> {
	return page.evaluate(
		async ({ drawnB64, canonB64, size, shellBox, headerBox }) => {
			const decode = async (b64: string) => {
				const img = new globalThis.Image();
				img.src = 'data:image/png;base64,' + b64;
				await img.decode();
				const ctx = new globalThis.OffscreenCanvas(size.width, size.height).getContext('2d')!;
				ctx.drawImage(img, 0, 0, size.width, size.height);
				return ctx.getImageData(0, 0, size.width, size.height).data;
			};
			const [drawn, canon] = await Promise.all([decode(drawnB64), decode(canonB64)]);
			const w = size.width;
			const maxD = (i: number) =>
				Math.max(
					Math.abs(drawn[i] - canon[i]),
					Math.abs(drawn[i + 1] - canon[i + 1]),
					Math.abs(drawn[i + 2] - canon[i + 2])
				);
			const visit = (box: TopHeaderBox, fn: (i: number) => void) => {
				for (let y = box.y; y < Math.min(size.height, box.y + box.height); y++)
					for (let x = box.x; x < Math.min(w, box.x + box.width); x++) fn((y * w + x) * 4);
			};
			let [shellDiffs, shellTotal, headerMatches, headerTotal] = [0, 0, 0, 0];
			visit(shellBox, (i) => {
				shellTotal++;
				if (maxD(i) > 8) shellDiffs++;
			});
			const counts = new Map<number, number>();
			visit(headerBox, (i) => {
				headerTotal++;
				if (maxD(i) <= 4) headerMatches++;
				const k = (drawn[i] << 16) | (drawn[i + 1] << 8) | drawn[i + 2];
				counts.set(k, (counts.get(k) ?? 0) + 1);
			});
			const domKey = [...counts].reduce((best, cur) => (cur[1] > best[1] ? cur : best), [0, -1])[0];
			const ref = (headerBox.y * w + headerBox.x) * 4;
			const fmt = (r: number, g: number, b: number) => `rgb(${r}, ${g}, ${b})`;
			return {
				shellDiff: shellTotal ? shellDiffs / shellTotal : 0,
				headerMatch: headerTotal ? headerMatches / headerTotal : 1,
				dominantRgb: fmt((domKey >> 16) & 255, (domKey >> 8) & 255, domKey & 255),
				expectedRgb: fmt(canon[ref], canon[ref + 1], canon[ref + 2])
			};
		},
		{ drawnB64: drawnPng.toString('base64'), canonB64: canonicalPng.toString('base64'), ...boxes }
	);
}
