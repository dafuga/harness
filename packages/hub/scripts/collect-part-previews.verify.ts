import { mkdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import sharp, { type OverlayOptions } from 'sharp';
import { measureNonBackgroundRatio } from './collect-part-previews.images';
import {
	MAX_THUMB_BYTES,
	MIN_FILE_BYTES,
	MIN_NON_BG_RATIO,
	THUMB_W,
	type PartPreviewManifest
} from './collect-part-previews.types';

/** Build one contact sheet PNG showing all thumbs at tile size (240x180) with labels. */
export async function buildContactSheet(
	manifest: PartPreviewManifest,
	outAssetsDir: string,
	publicPrefix: string,
	outPath: string
): Promise<void> {
	const entries = Object.entries(manifest).sort((a, b) => {
		if (a[1].scenario !== b[1].scenario) return a[1].scenario === 'populated' ? -1 : 1;
		return a[0].localeCompare(b[0]);
	});
	const [cols, tileW, tileH, labelH, pad] = [6, 240, 180, 26, 12];
	const cellW = tileW + pad;
	const cellH = tileH + labelH + pad;
	const rows = Math.max(1, Math.ceil(entries.length / cols));
	const sheetW = cols * cellW + pad;
	const sheetH = rows * cellH + pad;
	const prefix = publicPrefix.replace(/\/+$/, '') + '/';

	const composites: OverlayOptions[] = [];
	for (let i = 0; i < entries.length; i += 1) {
		const [name, entry] = entries[i];
		const left = pad + (i % cols) * cellW;
		const top = pad + Math.floor(i / cols) * cellH;
		const thumbFile = join(outAssetsDir, entry.thumbUrl.slice(prefix.length));
		const kb = Math.round((statSync(thumbFile).size / 1024) * 10) / 10;
		const tilePng = await sharp(thumbFile).resize(tileW, tileH).png().toBuffer();
		composites.push({ input: tilePng, left, top });
		const safeName = name.replace(/&/g, '&amp;').replace(/</g, '&lt;');
		const labelSvg = Buffer.from(
			`<svg width="${tileW}" height="${labelH}" xmlns="http://www.w3.org/2000/svg">
				<rect width="${tileW}" height="${labelH}" fill="#162432"/>
				<text x="8" y="17" font-family="sans-serif" font-size="11" font-weight="600" fill="#f2efe3">${safeName} (${kb} KB)</text>
			</svg>`
		);
		composites.push({ input: labelSvg, left, top: top + tileH });
	}
	mkdirSync(dirname(outPath), { recursive: true });
	await sharp({
		create: { width: sheetW, height: sheetH, channels: 4, background: { r: 230, g: 226, b: 214, alpha: 1 } }
	})
		.composite(composites)
		.png()
		.toFile(outPath);
}

async function verifyAssetUrl(
	part: string,
	kind: 'thumb' | 'full',
	url: string,
	prefix: string,
	outAssetsDir: string,
	errors: string[]
): Promise<void> {
	if (!url.startsWith(prefix)) {
		errors.push(`${part}: unexpected ${kind} URL "${url}"`);
		return;
	}
	const filePath = join(outAssetsDir, url.slice(prefix.length));
	const st = statSync(filePath, { throwIfNoEntry: false });
	if (!st || !st.isFile()) {
		errors.push(`${part}: missing ${kind} asset ${filePath}`);
		return;
	}
	if (st.size < MIN_FILE_BYTES) {
		errors.push(`${part}: ${kind} asset too small (${st.size} B < ${MIN_FILE_BYTES} B)`);
	}
	if (kind !== 'thumb') return;
	if (st.size > MAX_THUMB_BYTES) {
		errors.push(`${part}: thumb exceeds 40 KB (${st.size} B > ${MAX_THUMB_BYTES} B)`);
	}
	const buf = readFileSync(filePath);
	const meta = await sharp(buf).metadata();
	if ((meta.width ?? 0) > THUMB_W) {
		errors.push(`${part}: thumb width ${meta.width} > ${THUMB_W}`);
	}
	const ratio = await measureNonBackgroundRatio(buf);
	if (ratio < MIN_NON_BG_RATIO) {
		errors.push(`${part}: thumb is mostly blank (${(ratio * 100).toFixed(2)}% non-background pixels < 2%)`);
	}
}

/** Strict packaging gate: unique image per part, >=2 KB, thumb <=40 KB, >=2% non-bg pixels, required parts covered. */
export async function verifyPartPreviewCoverage(options: {
	manifest: PartPreviewManifest;
	outAssetsDir: string;
	publicPrefix?: string;
	requiredParts?: readonly string[];
}): Promise<{ ok: boolean; errors: string[] }> {
	const errors: string[] = [];
	const prefix = (options.publicPrefix ?? '/part-previews').replace(/\/+$/, '') + '/';
	for (const part of options.requiredParts ?? []) {
		if (!options.manifest[part]) {
			errors.push(`Missing preview for required page/component tile: ${part}`);
		}
	}
	const seenSha = new Map<string, string>();
	for (const [part, entry] of Object.entries(options.manifest)) {
		if (!/^[a-f0-9]{64}$/.test(entry.sha256)) errors.push(`${part}: invalid image sha256`);
		if (!/^[a-f0-9]{64}$/.test(entry.receiptSha256)) errors.push(`${part}: missing or invalid receiptSha256`);
		const prevOwner = seenSha.get(entry.sha256);
		if (prevOwner) errors.push(`${part}: shares duplicate picture sha256 with ${prevOwner}`);
		else seenSha.set(entry.sha256, part);
		await verifyAssetUrl(part, 'thumb', entry.thumbUrl, prefix, options.outAssetsDir, errors);
		await verifyAssetUrl(part, 'full', entry.fullUrl, prefix, options.outAssetsDir, errors);
	}
	return { ok: errors.length === 0, errors };
}
