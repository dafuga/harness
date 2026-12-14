import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import {
	HUB_LIGHT_BG,
	MAX_THUMB_BYTES,
	MIN_FILE_BYTES,
	THUMB_H,
	THUMB_W
} from './collect-part-previews.types';

/** Measure the fraction of pixels in a WebP/PNG buffer that differ clearly from its background. */
export async function measureNonBackgroundRatio(imgBytes: Buffer): Promise<number> {
	const { data, info } = await sharp(imgBytes)
		.ensureAlpha()
		.raw()
		.toBuffer({ resolveWithObject: true });
	const total = info.width * info.height;
	if (!total) return 0;
	const sx = Math.min(2, info.width - 1);
	const sy = Math.min(2, info.height - 1);
	const base = (sy * info.width + sx) * 4;
	const [r0, g0, b0] = [data[base], data[base + 1], data[base + 2]];
	let diff = 0;
	for (let i = 0; i < data.length; i += 4) {
		if (Math.abs(data[i] - r0) + Math.abs(data[i + 1] - g0) + Math.abs(data[i + 2] - b0) > 24) {
			diff += 1;
		}
	}
	return diff / total;
}

/** Crop a page PNG to its painted content bounding box + air px, keeping clean framing. */
export async function cropPageToContent(pngBytes: Buffer, airPx = 32): Promise<Buffer> {
	const { data, info } = await sharp(pngBytes)
		.ensureAlpha()
		.raw()
		.toBuffer({ resolveWithObject: true });
	const { width, height } = info;
	const sx = Math.min(4, width - 1);
	const sy = Math.min(4, height - 1);
	const base = (sy * width + sx) * 4;
	const [r0, g0, b0] = [data[base], data[base + 1], data[base + 2]];
	let minX = width;
	let minY = height;
	let maxX = 0;
	let maxY = 0;
	for (let y = 0; y < height; y += 2) {
		for (let x = 0; x < width; x += 2) {
			const i = (y * width + x) * 4;
			if (Math.abs(data[i] - r0) + Math.abs(data[i + 1] - g0) + Math.abs(data[i + 2] - b0) > 18) {
				if (x < minX) minX = x;
				if (x > maxX) maxX = x;
				if (y < minY) minY = y;
				if (y > maxY) maxY = y;
			}
		}
	}
	if (maxX <= minX || maxY <= minY) return pngBytes;
	const left = Math.max(0, minX - airPx);
	const top = Math.max(0, minY - airPx);
	const right = Math.min(width, maxX + airPx);
	const bottom = Math.min(height, maxY + airPx);
	const cropW = Math.max(320, right - left);
	const cropH = Math.max(240, bottom - top);
	return sharp(pngBytes)
		.extract({
			left,
			top,
			width: Math.min(width - left, cropW),
			height: Math.min(height - top, cropH)
		})
		.png()
		.toBuffer();
}

export async function encodeThumbUnderCap(
	sourceBytes: Buffer,
	mode: 'cover-nw' | 'contain-bg'
): Promise<Buffer> {
	const resizeOpts =
		mode === 'cover-nw'
			? { width: THUMB_W, height: THUMB_H, fit: 'cover' as const, position: 'northwest' as const }
			: { width: THUMB_W, height: THUMB_H, fit: 'contain' as const, background: HUB_LIGHT_BG };
	for (const quality of [85, 72, 60, 48, 36]) {
		const buf = await sharp(sourceBytes).resize(resizeOpts).webp({ quality }).toBuffer();
		if (buf.length >= MIN_FILE_BYTES && buf.length <= MAX_THUMB_BYTES) return buf;
		if (buf.length < MIN_FILE_BYTES) {
			const crisp = await sharp(sourceBytes)
				.resize(resizeOpts)
				.webp({ nearLossless: true, quality: 92 })
				.toBuffer();
			return crisp.length <= MAX_THUMB_BYTES ? crisp : buf;
		}
		if (quality === 36) return buf;
	}
	return sharp(sourceBytes).resize(resizeOpts).webp({ quality: 36 }).toBuffer();
}

export function loadHubThemeCss(root: string): string {
	const sheetPaths = [
		'packages/reports/src/lib/styles/app-tokens.css',
		'packages/reports/src/lib/styles/app-theme-light.css',
		'packages/desktop/src/lib/styles/design-0.css',
		'packages/desktop/src/lib/styles/design-1.css',
		'packages/desktop/src/lib/styles/design-2.css'
	];
	return sheetPaths
		.map((rel) => {
			const full = join(root, rel);
			return existsSync(full) ? readFileSync(full, 'utf8') : '';
		})
		.filter(Boolean)
		.join('\n');
}
