// Collect passed TestFactory populated desktop screenshots into content-hashed
// static WebP files (small 480px tile thumbs + full-size detail images) and a
// static JSON manifest for Explorer parts endpoints. Zero DB writes, zero new storage.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import sharp from 'sharp';

export type PartPreviewManifestEntry = {
	scenario: string;
	state: string;
	viewport: string;
	sha256: string;
	thumbUrl: string;
	fullUrl: string;
};

export type PartPreviewManifest = Record<string, PartPreviewManifestEntry>;

const sha256 = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');

function findPopulatedDesktopPngs(buildsDir: string): Map<string, { pngPath: string; mtimeMs: number }> {
	const found = new Map<string, { pngPath: string; mtimeMs: number }>();
	if (!existsSync(buildsDir)) return found;
	const runs = readdirSync(buildsDir)
		.filter((name) => !name.startsWith('.') && !name.startsWith('_'))
		.sort();
	for (const run of runs) {
		const runDir = join(buildsDir, run);
		if (!statSync(runDir, { throwIfNoEntry: false })?.isDirectory()) continue;
		for (const page of readdirSync(runDir)) {
			const pageDir = join(runDir, page);
			if (!statSync(pageDir, { throwIfNoEntry: false })?.isDirectory()) continue;
			const recPath = join(pageDir, 'run-receipt.json');
			if (!existsSync(recPath)) continue;
			let rec: { status?: string } | null = null;
			try {
				rec = JSON.parse(readFileSync(recPath, 'utf8'));
			} catch {
				continue;
			}
			if (rec?.status !== 'passed') continue;
			const proofDir = join(pageDir, 'proof-artifacts');
			if (!existsSync(proofDir)) continue;
			for (const part of readdirSync(proofDir)) {
				if (/Factory$/i.test(part)) continue;
				const pngPath = join(proofDir, part, 'populated', 'desktop.png');
				if (!existsSync(pngPath)) continue;
				const mtimeMs = statSync(pngPath).mtimeMs;
				const prev = found.get(part);
				if (!prev || mtimeMs >= prev.mtimeMs) {
					found.set(part, { pngPath, mtimeMs });
				}
			}
		}
	}
	return found;
}

/** Convert passed populated/desktop.png captures to content-hashed WebP thumb + full static assets. */
export async function collectPartPreviews(options: {
	buildsDir?: string;
	outAssetsDir?: string;
	outManifestPath?: string;
	publicPrefix?: string;
} = {}): Promise<PartPreviewManifest> {
	const root = process.cwd();
	const buildsDir = resolve(options.buildsDir ?? join(root, 'output/ember/opus/builds'));
	const outAssetsDir = resolve(options.outAssetsDir ?? join(root, 'packages/hub/static/part-previews'));
	const outManifestPath = resolve(
		options.outManifestPath ?? join(root, 'packages/hub/src/lib/generated/partPreviewManifest.json')
	);
	const publicPrefix = (options.publicPrefix ?? '/part-previews').replace(/\/+$/, '');
	mkdirSync(outAssetsDir, { recursive: true });
	mkdirSync(dirname(outManifestPath), { recursive: true });

	const candidates = findPopulatedDesktopPngs(buildsDir);
	const manifest: PartPreviewManifest = {};

	for (const [part, { pngPath }] of [...candidates.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
		const raw = readFileSync(pngPath);
		const hash = sha256(raw);
		const tag = hash.slice(0, 12);
		const thumbFile = `${tag}-thumb.webp`;
		const fullFile = `${tag}-full.webp`;
		const thumbDest = join(outAssetsDir, thumbFile);
		const fullDest = join(outAssetsDir, fullFile);

		if (!existsSync(thumbDest)) {
			await sharp(raw)
				.resize({ width: 480, withoutEnlargement: true })
				.webp({ quality: 78 })
				.toFile(thumbDest);
		}
		if (!existsSync(fullDest)) {
			await sharp(raw).webp({ quality: 85 }).toFile(fullDest);
		}
		manifest[part] = {
			scenario: 'populated',
			state: 'populated',
			viewport: 'desktop',
			sha256: hash,
			thumbUrl: `${publicPrefix}/${thumbFile}`,
			fullUrl: `${publicPrefix}/${fullFile}`
		};
	}

	writeFileSync(outManifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
	return manifest;
}

if (import.meta.main) {
	const manifest = await collectPartPreviews();
	const count = Object.keys(manifest).length;
	console.log(`Collected ${count} part preview(s): ${Object.keys(manifest).join(', ')}`);
}
