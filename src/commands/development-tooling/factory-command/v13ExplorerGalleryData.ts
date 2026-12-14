import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import sharp from 'sharp';
import {
	buildExplorerGallery,
	type ExplorerGalleryItem,
	type ExplorerGalleryState,
	type ExplorerProofCapture
} from '../../../../packages/reports/src/components/explorer-ui/explorer-gallery/explorerCaptureGallery';
import { toPlainWords } from './v12ExplorerCatalog';

function formatBuildLabel(iso: string): string {
	const ms = Date.parse(iso);
	if (!Number.isFinite(ms)) return 'Recorded build';
	const formatted = new Date(ms).toLocaleString('en-US', {
		dateStyle: 'medium',
		timeStyle: 'short'
	});
	return `Build of ${formatted}`;
}

function matchTopleftSidecar(dir: string, want: string): string | null {
	const sidecar = join(dir, 'proof-artifacts-topleft');
	const indexPath = join(sidecar, 'index.json');
	if (!want || want.length < 8 || !existsSync(indexPath)) return null;
	try {
		const idx = JSON.parse(readFileSync(indexPath, 'utf8')) as { bundleSha256?: string };
		const got = (idx.bundleSha256 ?? '').trim().toLowerCase();
		if (got.length >= 8 && (got.startsWith(want) || want.startsWith(got))) return sidecar;
	} catch {
		return null;
	}
	return null;
}

function findProofDirUpResumeChain(receiptPath: string, acceptedHash?: string): string | null {
	const want = (acceptedHash ?? '').trim().toLowerCase();
	let cur = dirname(receiptPath);
	let fallback: string | null = null;
	while (true) {
		const sidecar = matchTopleftSidecar(cur, want);
		if (sidecar) return sidecar;
		const candidate = join(cur, 'proof-artifacts');
		if (!fallback && existsSync(candidate)) fallback = candidate;
		if (!basename(cur).startsWith('resume-')) break;
		const parent = dirname(cur);
		if (parent === cur) break;
		cur = parent;
	}
	return fallback;
}

async function writeGalleryWebp(
	rawPng: Buffer,
	vp: 'desktop' | 'tablet' | 'phone',
	outGalleryDir?: string
): Promise<{ webpName: string; bytesWritten: number; filesWritten: number }> {
	const hash = createHash('sha256').update(rawPng).digest('hex').slice(0, 12);
	const webpName = `${hash}-${vp}.webp`;
	if (!outGalleryDir) return { webpName, bytesWritten: 0, filesWritten: 0 };
	const webpPath = join(outGalleryDir, webpName);
	if (!existsSync(webpPath)) {
		const webpBuf = await sharp(rawPng).webp({ quality: 80 }).toBuffer();
		writeFileSync(webpPath, webpBuf);
		return { webpName, bytesWritten: webpBuf.length, filesWritten: 1 };
	}
	return { webpName, bytesWritten: statSync(webpPath).size, filesWritten: 0 };
}

const SHORT_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function formatReadableCaptureTime(iso: string): string {
	const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(iso.trim());
	if (!m) return iso;
	const mon = SHORT_MONTHS[Number(m[2]) - 1];
	const day = Number(m[3]);
	return mon && day >= 1 && day <= 31 ? `${mon} ${day}, ${m[4]}:${m[5]}` : iso;
}

/**
 * Build a real `ExplorerGalleryItem[]` via `buildExplorerGallery` from an accepted
 * receipt's actual `proof-artifacts/<partName>/<state>/{desktop,tablet,phone}.png` files.
 */
export async function buildV13PartGallery(options: {
	receiptPath: string;
	partName: string;
	buildId: string;
	declaredStates: ExplorerGalleryState[];
	outGalleryDir?: string;
	publicPrefix?: string;
}): Promise<{
	gallery: Array<ExplorerGalleryItem & { rawBuildId?: string }>;
	bytesWritten: number;
	filesWritten: number;
}> {
	const hashFromBuildId = options.buildId.includes(':') ? options.buildId.split(':').pop() : options.buildId;
	const proofDir = findProofDirUpResumeChain(options.receiptPath, hashFromBuildId);
	const partDir = proofDir ? join(proofDir, options.partName) : null;
	const captures: ExplorerProofCapture[] = [];
	const rawBySlot = new Map<string, string>();
	const discoveredStates = new Map<string, ExplorerGalleryState>(
		options.declaredStates.map((s) => [s.id, s])
	);
	let bytesWritten = 0;
	let filesWritten = 0;

	if (partDir && existsSync(partDir)) {
		if (options.outGalleryDir) mkdirSync(options.outGalleryDir, { recursive: true });
		const prefix = (options.publicPrefix ?? '/part-previews/gallery').replace(/\/+$/, '');
		for (const stateEntry of readdirSync(partDir, { withFileTypes: true })) {
			if (!stateEntry.isDirectory()) continue;
			const stateId = stateEntry.name;
			if (!discoveredStates.has(stateId)) {
				discoveredStates.set(stateId, { id: stateId, title: toPlainWords(stateId) });
			}
			const statePath = join(partDir, stateId);
			for (const vp of ['desktop', 'tablet', 'phone'] as const) {
				const pngPath = join(statePath, `${vp}.png`);
				if (!existsSync(pngPath)) continue;
				const rawPng = readFileSync(pngPath);
				const mtimeIso = statSync(pngPath).mtime.toISOString();
				const written = await writeGalleryWebp(rawPng, vp, options.outGalleryDir);
				bytesWritten += written.bytesWritten;
				filesWritten += written.filesWritten;
				rawBySlot.set(`${stateId}|${vp}`, mtimeIso);
				captures.push({
					state: stateId,
					viewport: vp,
					url: `${prefix}/${written.webpName}`,
					build: formatBuildLabel(mtimeIso),
					capturedAt: formatReadableCaptureTime(mtimeIso)
				});
			}
		}
	}

	const states = [...discoveredStates.values()];
	if (states.length === 0) states.push({ id: 'populated', title: 'Populated' });
	const gallery = buildExplorerGallery({ states, captures }).map((item) => ({
		...item,
		...(item.missing
			? {}
			: {
					rawBuildId: options.buildId,
					...(rawBySlot.has(item.id) ? { rawCapturedAt: rawBySlot.get(item.id) } : {})
				})
	}));
	return { gallery, bytesWritten, filesWritten };
}
