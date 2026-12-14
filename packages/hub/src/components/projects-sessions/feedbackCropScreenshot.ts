export interface NormalizedCropRect {
	x: number;
	y: number;
	width: number;
	height: number;
}

const PNG_PREFIX = 'data:image/png;base64,';

function clamp(value: number, min: number, max: number): number {
	return Math.min(max, Math.max(min, value));
}

/** @pure Clamp a normalized [0, 1] crop rectangle strictly inside the image bounds. */
export function clampCropRect(crop: NormalizedCropRect): NormalizedCropRect | null {
	const { x: cx, y: cy, width: cw, height: ch } = crop;
	if (![cx, cy, cw, ch].every(Number.isFinite) || cw <= 0 || ch <= 0) return null;
	const x = clamp(cx, 0, 1);
	const y = clamp(cy, 0, 1);
	if (x >= 1 || y >= 1) return null;
	const width = clamp(cw, 0.01, 1 - x);
	const height = clamp(ch, 0.01, 1 - y);
	return { x, y, width, height };
}

function loadImage(src: string): Promise<HTMLImageElement> {
	if (typeof Image === 'undefined') return Promise.reject(new Error('Image unavailable'));
	return new Promise((resolve, reject) => {
		const img = new Image();
		img.onload = () => resolve(img);
		img.onerror = () => reject(new Error('Image load failed'));
		img.src = src;
	});
}

function hasVisiblePixel(ctx: CanvasRenderingContext2D, width: number, height: number): boolean {
	if (typeof ctx.getImageData !== 'function') return true;
	const data = ctx.getImageData(0, 0, width, height).data;
	for (let i = 3; i < data.length; i += 4) {
		if (data[i] > 0) return true;
	}
	return false;
}

/** CropScreenshot action: produce a cropped PNG data URL from screenshot + normalized crop rect. */
export async function cropScreenshot(
	screenshot: string,
	crop: NormalizedCropRect,
	doc: Document | undefined = typeof document !== 'undefined' ? document : undefined
): Promise<string> {
	if (!screenshot.startsWith(PNG_PREFIX) || screenshot.length <= PNG_PREFIX.length) {
		throw new Error('Cannot crop PNG: invalid PNG data URL');
	}
	if (!doc || typeof Image === 'undefined') {
		throw new Error('Cannot crop PNG: document or Image is unavailable');
	}
	const clamped = clampCropRect(crop);
	if (!clamped) throw new Error('Cannot crop PNG: invalid crop rectangle');
	const img = await loadImage(screenshot);
	if (img.width <= 0 || img.height <= 0) throw new Error('Cannot crop PNG: image has zero dimensions');
	const sx = Math.round(clamped.x * img.width);
	const sy = Math.round(clamped.y * img.height);
	const sw = Math.max(1, Math.round(clamped.width * img.width));
	const sh = Math.max(1, Math.round(clamped.height * img.height));
	const canvas = doc.createElement('canvas');
	canvas.width = sw;
	canvas.height = sh;
	const ctx = canvas.getContext('2d');
	if (!ctx) throw new Error('Cannot crop PNG: 2D canvas context is unavailable');
	ctx.drawImage(img, sx, sy, sw, sh, 0, 0, sw, sh);
	if (!hasVisiblePixel(ctx, sw, sh)) throw new Error('Cannot crop PNG: cropped image is blank');
	const dataUrl = canvas.toDataURL('image/png');
	if (!dataUrl.startsWith(PNG_PREFIX) || dataUrl.length <= PNG_PREFIX.length) {
		throw new Error('Cannot crop PNG: failed to encode PNG data URL');
	}
	return dataUrl;
}
