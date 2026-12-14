import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';

export type GalleryViewport = 'desktop' | 'tablet' | 'phone';

export const MAX_DOMINANT_COLOR_RATIO = 0.95;
export const GALLERY_W = 800;
export const GALLERY_H = 600;
const GALLERY_BG = { r: 242, g: 239, b: 227, alpha: 1 }; // #f2efe3

/** Pad any gallery image to exact 4:3 (matching .ex-gallery-shot) with #f2efe3 background. */
export async function padToGallery4x3Webp(imageBytes: Buffer): Promise<Buffer> {
	return sharp(imageBytes)
		.resize(GALLERY_W, GALLERY_H, { fit: 'contain', background: GALLERY_BG })
		.webp({ quality: 85 })
		.toBuffer();
}

/** Compute the share of pixels belonging to the single most common quantized RGB bucket. */
export async function measureDominantColorRatio(imageBytes: Buffer): Promise<number> {
	const { data, info } = await sharp(imageBytes)
		.resize(120, 90, { fit: 'inside', withoutEnlargement: true })
		.removeAlpha()
		.raw()
		.toBuffer({ resolveWithObject: true });
	const total = info.width * info.height;
	if (!total) return 1;
	const counts = new Map<number, number>();
	let maxCount = 0;
	for (let i = 0; i < data.length; i += 3) {
		const key = ((data[i] >> 4) << 8) | ((data[i + 1] >> 4) << 4) | (data[i + 2] >> 4);
		const next = (counts.get(key) ?? 0) + 1;
		counts.set(key, next);
		if (next > maxCount) maxCount = next;
	}
	return maxCount / total;
}

/** Verify a gallery capture is not nearly blank, has readable dimensions, and has visible text. */
export async function assertGalleryImageQuality(
	label: string,
	imageBytes: Buffer,
	visibleText?: string
): Promise<{ dominantRatio: number; width: number; height: number }> {
	const meta = await sharp(imageBytes).metadata();
	const width = meta.width ?? 0;
	const height = meta.height ?? 0;
	if (width < 40 || height < 24) {
		throw new Error(`Gallery image too small (${label}: ${width}x${height})`);
	}
	const dominantRatio = await measureDominantColorRatio(imageBytes);
	if (dominantRatio >= MAX_DOMINANT_COLOR_RATIO) {
		throw new Error(
			`Gallery image is nearly blank (${label}: dominantColor=${(dominantRatio * 100).toFixed(1)}% >= ${MAX_DOMINANT_COLOR_RATIO * 100}%)`
		);
	}
	if (visibleText !== undefined && visibleText.trim().length === 0) {
		throw new Error(`Gallery component has no visible title/text (${label})`);
	}
	return { dominantRatio, width, height };
}

/** Validate and write natural-size per-viewport component gallery WebPs. */
export async function writeComponentGalleryClips(
	comp: string,
	clips: Partial<Record<GalleryViewport, Buffer>>,
	outGalleryDir: string,
	publicPrefix: string,
	visibleText?: string
): Promise<Partial<Record<GalleryViewport, string>>> {
	mkdirSync(outGalleryDir, { recursive: true });
	const prefix = publicPrefix.replace(/\/+$/, '');
	const urls: Partial<Record<GalleryViewport, string>> = {};
	for (const vp of ['desktop', 'tablet', 'phone'] as const) {
		const png = clips[vp];
		if (!png) continue;
		await assertGalleryImageQuality(`${comp}:${vp}`, png, visibleText);
		const webp = await padToGallery4x3Webp(png);
		const tag = createHash('sha256').update(webp).digest('hex').slice(0, 12);
		const file = `${tag}-${vp}.webp`;
		writeFileSync(join(outGalleryDir, file), webp);
		urls[vp] = `${prefix}/${file}`;
	}
	return urls;
}
