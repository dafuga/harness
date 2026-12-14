// Collect ONLY accepted TestFactory page/component previews and factory plan sheets
// into content-hashed static WebP files (480x360 4:3 thumbs + full-size detail WebPs)
// plus partPreviewManifest.json with receiptSha256.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import sharp from 'sharp';
import { collectReceiptPathsUnder, parseVerifiedReceipt } from '../../../src/commands/development-tooling/factory-command/v7PreviewReceipt';
import { loadAcceptedBuilds, resolveProofDirForReceipt } from './collect-part-previews.builds';
import { renderComponentClipsFromAcceptedPages } from './collect-part-previews.clips';
import { renderFactoryCardThumbWebp } from './collect-part-previews.factory-thumb';
import { writeComponentGalleryClips } from './collect-part-previews.gallery';
import { cropPageToContent, encodeThumbUnderCap, measureNonBackgroundRatio } from './collect-part-previews.images';
import type {
	AcceptedBuildEntry,
	CollectPartPreviewsOptions,
	ComponentClipTarget,
	PartPreviewManifest,
	PartPreviewManifestEntry
} from './collect-part-previews.types';
import { buildContactSheet, verifyPartPreviewCoverage } from './collect-part-previews.verify';

export type { AcceptedBuildEntry, PartPreviewManifest, PartPreviewManifestEntry };
export { buildContactSheet, loadAcceptedBuilds, measureNonBackgroundRatio, resolveProofDirForReceipt, verifyPartPreviewCoverage };

const sha256 = (bytes: Buffer | string) => createHash('sha256').update(bytes).digest('hex');
const DEFAULT_DEPLOY_MD = 'output/v9-trial/DEPLOY.md';
const DEFAULT_ACCEPTED_LISTS = ['output/ember/opus/accepted/v11.txt', 'output/ember/opus/accepted/v12.txt', 'output/ember/opus/accepted/v13.txt'];
const LEGACY_PAGE_FACTORY_RE =
	/^(?:Agents|Home|Hub[A-Za-z]+|NeedsYou[A-Za-z]+|Plans|ProjectDetail|Reminders|Sync|TaskDetail|Tasks|Vault|VaultRequests)Factory$|^UiDesign$/;

type WritePairFn = (
	part: string,
	fullSourcePng: Buffer,
	thumbMode: 'cover-nw' | 'contain-bg',
	meta: { scenario: string; state: string; viewport: string; receiptSha256: string; runId?: string; commit?: string },
	thumbOverrideWebp?: Buffer
) => Promise<void>;

async function collectAcceptedPageEntry(
	build: AcceptedBuildEntry,
	writePair: WritePairFn,
	componentTargets: ComponentClipTarget[]
): Promise<void> {
	const passedCandidates = collectReceiptPathsUnder(build.pageDir)
		.map((p) => {
			try {
				const rawBytes = readFileSync(p);
				const parsed = JSON.parse(rawBytes.toString('utf8')) as { status?: string; commit?: string; landedCommit?: string };
				if (parsed.status !== 'passed') return null;
				const verified = parseVerifiedReceipt(build.pageKey, p, build.runId, true);
				return { path: p, rawBytes, parsed, verified, mtimeMs: statSync(p).mtimeMs };
			} catch {
				return null;
			}
		})
		.filter((x): x is NonNullable<typeof x> => Boolean(x))
		.sort((a, b) => b.mtimeMs - a.mtimeMs);
	const chosen =
		(build.commit
			? passedCandidates.find((c) => c.verified?.codeSha256.toLowerCase().startsWith(build.commit!.toLowerCase()))
			: null) ?? passedCandidates[0];
	if (!chosen) return;
	const receiptSha256 = sha256(chosen.rawBytes);
	const commit = build.commit ?? chosen.parsed.landedCommit ?? chosen.parsed.commit;
	const proofDir = resolveProofDirForReceipt(chosen.path, chosen.verified?.codeSha256 ?? build.commit);
	if (!proofDir || !existsSync(proofDir)) return;

	for (const part of readdirSync(proofDir).sort()) {
		if (/Factory$/i.test(part)) continue;
		const stateName = part === 'FeedbackWidget' && existsSync(join(proofDir, part, 'open', 'desktop.png')) ? 'open' : 'populated';
		const pngPath = join(proofDir, part, stateName, 'desktop.png');
		if (!existsSync(pngPath)) continue;
		const isPageOrShell =
			part === 'HubPagesShell' || part === 'FeedbackWidget' || part.endsWith('Page') || (/^Project[A-Z]/.test(part) && !part.endsWith('Card'));
		if (isPageOrShell || part === 'PageHeading') {
			const rawPng = readFileSync(pngPath);
			const cropped = part === 'HubPagesShell' ? rawPng : await cropPageToContent(rawPng, part === 'PageHeading' ? 24 : 32);
			await writePair(part, cropped, part === 'HubPagesShell' ? 'cover-nw' : 'contain-bg', {
				scenario: stateName,
				state: stateName,
				viewport: 'desktop',
				receiptSha256,
				runId: build.runId,
				commit
			});
		} else {
			componentTargets.push({ component: part, build, receiptSha256 });
		}
	}
}

async function collectFactoryPlanSheets(
	root: string,
	manifest: PartPreviewManifest,
	writePair: WritePairFn
): Promise<void> {
	const factoriesDir = join(root, 'designs', 'factories');
	if (!existsSync(factoriesDir)) return;
	for (const name of readdirSync(factoriesDir).sort()) {
		if (manifest[name] || LEGACY_PAGE_FACTORY_RE.test(name)) continue;
		const dir = join(factoriesDir, name);
		if (!statSync(dir, { throwIfNoEntry: false })?.isDirectory()) continue;
		const sheetPath = join(dir, 'sheet.png');
		if (!existsSync(sheetPath)) continue;
		const receiptSource =
			['receipt.json', 'approved.json', 'factory.json'].map((f) => join(dir, f)).find((p) => existsSync(p)) ?? sheetPath;
		const receiptSha256 = sha256(readFileSync(receiptSource));
		const rawSheet = readFileSync(sheetPath);
		const fJson = join(dir, 'factory.json');
		const steps = existsSync(fJson)
			? ((JSON.parse(readFileSync(fJson, 'utf8')) as { steps?: Array<{ id?: string; kind?: string }> }).steps ?? [])
					.filter((s) => typeof s?.id === 'string' && s.id.trim().length > 0)
					.map((s) => ({ id: s.id!.trim(), kind: typeof s.kind === 'string' ? s.kind : 'code' }))
			: [];
		const thumbOverride = steps.length ? (await renderFactoryCardThumbWebp(name, steps)).webp : undefined;
		await writePair(name, rawSheet, 'contain-bg', { scenario: 'plan-sheet', state: 'plan-sheet', viewport: 'sheet', receiptSha256 }, thumbOverride);
	}
}

export async function collectPartPreviews(options: CollectPartPreviewsOptions = {}): Promise<PartPreviewManifest> {
	const root = resolve(options.root ?? process.cwd());
	const buildsDir = resolve(options.buildsDir ?? join(root, 'output/ember/opus/builds'));
	const outAssetsDir = resolve(options.outAssetsDir ?? join(root, 'packages/hub/static/part-previews'));
	const outManifestPath = resolve(options.outManifestPath ?? join(root, 'packages/hub/src/lib/generated/partPreviewManifest.json'));
	const publicPrefix = (options.publicPrefix ?? '/part-previews').replace(/\/+$/, '');
	mkdirSync(outAssetsDir, { recursive: true });
	mkdirSync(dirname(outManifestPath), { recursive: true });

	const accepted = loadAcceptedBuilds(root, buildsDir, options.deployMdPath ?? DEFAULT_DEPLOY_MD, options.acceptedLists ?? DEFAULT_ACCEPTED_LISTS);
	const manifest: PartPreviewManifest = {};
	const usedFiles = new Set<string>();
	const componentTargets: ComponentClipTarget[] = [];

	const writePair: WritePairFn = async (part, fullSourcePng, thumbMode, meta, thumbOverrideWebp) => {
		const thumbBuf = thumbOverrideWebp ?? (await encodeThumbUnderCap(fullSourcePng, thumbMode));
		const fullBuf = await sharp(fullSourcePng).webp({ quality: 85 }).toBuffer();
		const hash = sha256(thumbBuf);
		const tag = hash.slice(0, 12);
		const [thumbFile, fullFile] = [`${tag}-thumb.webp`, `${tag}-full.webp`];
		writeFileSync(join(outAssetsDir, thumbFile), thumbBuf);
		writeFileSync(join(outAssetsDir, fullFile), fullBuf);
		usedFiles.add(thumbFile);
		usedFiles.add(fullFile);
		manifest[part] = {
			scenario: meta.scenario,
			state: meta.state,
			viewport: meta.viewport,
			sha256: hash,
			receiptSha256: meta.receiptSha256,
			...(meta.runId ? { runId: meta.runId } : {}),
			...(meta.commit ? { commit: meta.commit } : {}),
			thumbUrl: `${publicPrefix}/${thumbFile}`,
			fullUrl: `${publicPrefix}/${fullFile}`
		};
	};

	for (const build of accepted.values()) await collectAcceptedPageEntry(build, writePair, componentTargets);
	const clippedComponents = await renderComponentClipsFromAcceptedPages(root, accepted, componentTargets);
	const outGalleryDir = join(outAssetsDir, 'gallery');
	for (const [comp, clip] of [...clippedComponents.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
		await writePair(comp, clip.pngBytes, 'contain-bg', {
			scenario: 'populated', state: 'populated', viewport: 'desktop',
			receiptSha256: clip.receiptSha256, runId: clip.runId, commit: clip.commit
		});
		if (clip.galleryClips) {
			manifest[comp].galleryClips = await writeComponentGalleryClips(comp, clip.galleryClips, outGalleryDir, `${publicPrefix}/gallery`, clip.visibleText);
		}
	}
	if (options.includeFactories !== false) await collectFactoryPlanSheets(root, manifest, writePair);

	for (const file of readdirSync(outAssetsDir)) {
		if (file.endsWith('.webp') && !file.startsWith('sample-') && !usedFiles.has(file)) {
			rmSync(join(outAssetsDir, file), { force: true });
		}
	}
	const sortedManifest: PartPreviewManifest = {};
	for (const key of Object.keys(manifest).sort()) sortedManifest[key] = manifest[key];
	writeFileSync(outManifestPath, JSON.stringify(sortedManifest, null, 2) + '\n', 'utf8');
	if (options.contactSheetPath) {
		await buildContactSheet(sortedManifest, outAssetsDir, publicPrefix, resolve(root, options.contactSheetPath));
	}
	return sortedManifest;
}

if (import.meta.main) {
	const args = process.argv.slice(2);
	const checkOnly = args.includes('--check');
	const listPaths: string[] = [];
	const requiredParts: string[] = [];
	let contactSheetPath: string | undefined;
	for (let i = 0; i < args.length; i += 1) {
		if (args[i] === '--receipts-list' && args[i + 1]) listPaths.push(args[++i]);
		else if (args[i] === '--require-parts' && args[i + 1]) {
			requiredParts.push(...args[++i].split(',').map((s) => s.trim()).filter(Boolean));
		} else if (args[i] === '--contact-sheet' && args[i + 1]) contactSheetPath = args[++i];
	}
	const root = process.cwd();
	const outAssetsDir = resolve(join(root, 'packages/hub/static/part-previews'));
	const manifest = await collectPartPreviews({
		...(listPaths.length ? { acceptedLists: listPaths } : {}),
		...(contactSheetPath ? { contactSheetPath } : {})
	});
	const pagesAndComponents = Object.values(manifest).filter((m) => m.scenario === 'populated').length;
	const factories = Object.values(manifest).filter((m) => m.scenario === 'plan-sheet').length;
	console.log(`Collected ${Object.keys(manifest).length} preview(s) (${pagesAndComponents} accepted pages/components + ${factories} factory plan sheets)`);
	if (contactSheetPath) console.log(`Contact sheet written: ${contactSheetPath}`);
	if (checkOnly || requiredParts.length > 0) {
		const gate = await verifyPartPreviewCoverage({ manifest, outAssetsDir, requiredParts });
		if (!gate.ok) {
			for (const err of gate.errors) console.error('PREVIEW_GATE_FAILED:', err);
			process.exit(1);
		}
		console.log('Preview packaging check PASSED (unique images, >=2 KB, <=40 KB thumbs, >=2% non-bg pixels).');
	}
}
