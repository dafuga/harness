import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { afterEach, describe, expect, test } from 'vitest';
import { MIN_FILE_BYTES, type PartPreviewManifest } from '../packages/hub/scripts/collect-part-previews.types';
import { verifyPartPreviewCoverage } from '../packages/hub/scripts/collect-part-previews.verify';

const tempDirs: string[] = [];

function makeTempDir(): string {
	const dir = mkdtempSync(join(tmpdir(), 'preview-verify-'));
	tempDirs.push(dir);
	return dir;
}

function makeManifest(part: string, thumbName: string, fullName: string, sha: string): PartPreviewManifest {
	return {
		[part]: {
			scenario: 'populated',
			state: 'populated',
			viewport: 'desktop',
			sha256: sha,
			receiptSha256: 'b'.repeat(64),
			thumbUrl: `/part-previews/${thumbName}`,
			fullUrl: `/part-previews/${fullName}`
		}
	};
}

afterEach(() => {
	while (tempDirs.length > 0) {
		rmSync(tempDirs.pop()!, { recursive: true, force: true });
	}
});

describe('verifyPartPreviewCoverage small-asset validation', () => {
	test('small genuine label (< 2048 B) with valid dimensions and non-bg pixels passes', async () => {
		const dir = makeTempDir();
		const pillSvg = Buffer.from(
			'<svg xmlns="http://www.w3.org/2000/svg" width="96" height="32">' +
				'<rect width="96" height="32" fill="#f2efe3"/>' +
				'<rect x="8" y="4" width="80" height="24" rx="12" fill="#162432"/>' +
				'<text x="20" y="20" font-family="sans-serif" font-size="12" fill="#f2efe3">Active</text>' +
				'</svg>'
		);
		const webp = await sharp(pillSvg).webp({ quality: 80 }).toBuffer();
		expect(webp.length).toBeLessThan(MIN_FILE_BYTES);
		writeFileSync(join(dir, 'pill-thumb.webp'), webp);
		writeFileSync(join(dir, 'pill-full.webp'), webp);
		const sha = createHash('sha256').update(webp).digest('hex');

		const res = await verifyPartPreviewCoverage({
			manifest: makeManifest('StatusPill', 'pill-thumb.webp', 'pill-full.webp', sha),
			outAssetsDir: dir
		});
		expect(res.ok).toBe(true);
		expect(res.errors).toEqual([]);
	});

	test('single-colour small picture (< 2048 B) fails', async () => {
		const dir = makeTempDir();
		const blank = await sharp({
			create: { width: 96, height: 32, channels: 4, background: { r: 242, g: 239, b: 227, alpha: 1 } }
		})
			.webp({ quality: 80 })
			.toBuffer();
		expect(blank.length).toBeLessThan(MIN_FILE_BYTES);
		writeFileSync(join(dir, 'blank-thumb.webp'), blank);
		writeFileSync(join(dir, 'blank-full.webp'), blank);
		const sha = createHash('sha256').update(blank).digest('hex');

		const res = await verifyPartPreviewCoverage({
			manifest: makeManifest('StatusPill', 'blank-thumb.webp', 'blank-full.webp', sha),
			outAssetsDir: dir
		});
		expect(res.ok).toBe(false);
		expect(res.errors.some((e) => e.includes('too small'))).toBe(true);
	});

	test('broken/corrupted file fails', async () => {
		const dir = makeTempDir();
		const junk = Buffer.from('not-a-valid-webp-file');
		writeFileSync(join(dir, 'bad-thumb.webp'), junk);
		writeFileSync(join(dir, 'bad-full.webp'), junk);
		const sha = createHash('sha256').update(junk).digest('hex');

		const res = await verifyPartPreviewCoverage({
			manifest: makeManifest('StatusPill', 'bad-thumb.webp', 'bad-full.webp', sha),
			outAssetsDir: dir
		});
		expect(res.ok).toBe(false);
		expect(res.errors.some((e) => e.includes('corrupted or unreadable'))).toBe(true);
	});

	test('missing file fails', async () => {
		const dir = makeTempDir();
		const res = await verifyPartPreviewCoverage({
			manifest: makeManifest('StatusPill', 'missing-thumb.webp', 'missing-full.webp', 'a'.repeat(64)),
			outAssetsDir: dir
		});
		expect(res.ok).toBe(false);
		expect(res.errors.some((e) => e.includes('missing thumb asset'))).toBe(true);
		expect(res.errors.some((e) => e.includes('missing full asset'))).toBe(true);
	});
});
