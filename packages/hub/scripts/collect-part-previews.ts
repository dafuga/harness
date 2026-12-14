// Collect passed TestFactory populated desktop screenshots (pages & components)
// and factory plan sheets into content-hashed static WebP files (480px tile thumb
// + full-size detail image) plus partPreviewManifest.json with receiptSha256.
// Zero DB writes, zero new storage. Supports --check for v12 packaging gates.
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import sharp from 'sharp';

export type PartPreviewManifestEntry = {
	scenario: string;
	state: string;
	viewport: string;
	sha256: string;
	receiptSha256: string;
	runId?: string;
	commit?: string;
	thumbUrl: string;
	fullUrl: string;
};

export type PartPreviewManifest = Record<string, PartPreviewManifestEntry>;

const sha256 = (bytes: Buffer | string) => createHash('sha256').update(bytes).digest('hex');

type CandidatePreview = {
	pngPath: string;
	receiptSha256: string;
	runId?: string;
	commit?: string;
	scenario: string;
	state: string;
	viewport: string;
	priority: number;
	mtimeMs: number;
};

type AcceptedReceiptRef = {
	page: string;
	runId: string;
	commit?: string;
	priority: number;
};

const DEFAULT_ACCEPTED_LISTS = [
	'/private/tmp/claude-501/s/235612550581/scratchpad/v11.txt',
	'/private/tmp/claude-501/s/235612550581/scratchpad/v12.txt'
];

export function parseAcceptedReceiptLists(paths: readonly string[]): AcceptedReceiptRef[] {
	const refs: AcceptedReceiptRef[] = [];
	paths.forEach((listPath, idx) => {
		if (!existsSync(listPath)) return;
		const lines = readFileSync(listPath, 'utf8').split(/\r?\n/);
		for (const raw of lines) {
			const line = raw.trim();
			if (!line || line.startsWith('#')) continue;
			const parts = line.split(/\s+/);
			if (parts.length < 2) continue;
			const [page, runId, commit] = parts;
			if (!/^\d{6}$/.test(runId)) continue;
			refs.push({ page, runId, commit, priority: 100 + idx });
		}
	});
	return refs;
}

function collectFromRunDir(
	pageDir: string,
	runId: string,
	priority: number,
	commitHint: string | undefined,
	found: Map<string, CandidatePreview>
): void {
	const recPath = join(pageDir, 'run-receipt.json');
	if (!existsSync(recPath)) return;
	const recRaw = readFileSync(recPath);
	let rec: { status?: string; commit?: string; landedCommit?: string } | null = null;
	try {
		rec = JSON.parse(recRaw.toString('utf8'));
	} catch {
		return;
	}
	if (rec?.status !== 'passed') return;
	const receiptSha256 = sha256(recRaw);
	const commit = commitHint ?? rec.landedCommit ?? rec.commit;
	const proofDir = join(pageDir, 'proof-artifacts');
	if (!existsSync(proofDir)) return;
	for (const part of readdirSync(proofDir)) {
		if (/Factory$/i.test(part)) continue;
		const pngPath = join(proofDir, part, 'populated', 'desktop.png');
		if (!existsSync(pngPath)) continue;
		const mtimeMs = statSync(pngPath).mtimeMs;
		const prev = found.get(part);
		if (!prev || priority > prev.priority || (priority === prev.priority && mtimeMs >= prev.mtimeMs)) {
			found.set(part, {
				pngPath,
				receiptSha256,
				runId,
				...(commit ? { commit } : {}),
				scenario: 'populated',
				state: 'populated',
				viewport: 'desktop',
				priority,
				mtimeMs
			});
		}
	}
}

function findPopulatedDesktopPngs(
	buildsDir: string,
	acceptedLists: readonly string[]
): Map<string, CandidatePreview> {
	const found = new Map<string, CandidatePreview>();
	if (!existsSync(buildsDir)) return found;
	// 1. Scan all passed receipts at baseline priority 1
	const runs = readdirSync(buildsDir)
		.filter((name) => !name.startsWith('.') && !name.startsWith('_'))
		.sort();
	for (const run of runs) {
		const runDir = join(buildsDir, run);
		if (!statSync(runDir, { throwIfNoEntry: false })?.isDirectory()) continue;
		for (const page of readdirSync(runDir)) {
			const pageDir = join(runDir, page);
			if (!statSync(pageDir, { throwIfNoEntry: false })?.isDirectory()) continue;
			collectFromRunDir(pageDir, run, 1, undefined, found);
		}
	}
	// 2. Apply explicit accepted release lists (v11.txt, v12.txt) at higher priority
	for (const ref of parseAcceptedReceiptLists(acceptedLists)) {
		const pageDir = join(buildsDir, ref.runId, ref.page);
		if (statSync(pageDir, { throwIfNoEntry: false })?.isDirectory()) {
			collectFromRunDir(pageDir, ref.runId, ref.priority, ref.commit, found);
		}
	}
	return found;
}

function findFactoryPlanSheets(root: string, found: Map<string, CandidatePreview>): void {
	const factoriesDir = join(root, 'designs', 'factories');
	if (!existsSync(factoriesDir)) return;
	for (const name of readdirSync(factoriesDir).sort()) {
		if (found.has(name)) continue;
		const dir = join(factoriesDir, name);
		if (!statSync(dir, { throwIfNoEntry: false })?.isDirectory()) continue;
		const sheetPath = join(dir, 'sheet.png');
		if (!existsSync(sheetPath)) continue;
		const receiptSource =
			['receipt.json', 'approved.json', 'factory.json']
				.map((f) => join(dir, f))
				.find((p) => existsSync(p)) ?? sheetPath;
		const receiptSha256 = sha256(readFileSync(receiptSource));
		found.set(name, {
			pngPath: sheetPath,
			receiptSha256,
			scenario: 'plan-sheet',
			state: 'plan-sheet',
			viewport: 'sheet',
			priority: 1,
			mtimeMs: statSync(sheetPath).mtimeMs
		});
	}
}

/** Convert passed populated/desktop.png captures & factory plan sheets to content-hashed WebP assets. */
export async function collectPartPreviews(
	options: {
		root?: string;
		buildsDir?: string;
		outAssetsDir?: string;
		outManifestPath?: string;
		publicPrefix?: string;
		acceptedLists?: readonly string[];
		includeFactories?: boolean;
	} = {}
): Promise<PartPreviewManifest> {
	const root = resolve(options.root ?? process.cwd());
	const buildsDir = resolve(options.buildsDir ?? join(root, 'output/ember/opus/builds'));
	const outAssetsDir = resolve(options.outAssetsDir ?? join(root, 'packages/hub/static/part-previews'));
	const outManifestPath = resolve(
		options.outManifestPath ?? join(root, 'packages/hub/src/lib/generated/partPreviewManifest.json')
	);
	const publicPrefix = (options.publicPrefix ?? '/part-previews').replace(/\/+$/, '');
	const acceptedLists = options.acceptedLists ?? DEFAULT_ACCEPTED_LISTS;
	mkdirSync(outAssetsDir, { recursive: true });
	mkdirSync(dirname(outManifestPath), { recursive: true });

	const candidates = findPopulatedDesktopPngs(buildsDir, acceptedLists);
	if (options.includeFactories !== false) {
		findFactoryPlanSheets(root, candidates);
	}
	const manifest: PartPreviewManifest = {};

	for (const [part, cand] of [...candidates.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
		const raw = readFileSync(cand.pngPath);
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
			scenario: cand.scenario,
			state: cand.state,
			viewport: cand.viewport,
			sha256: hash,
			receiptSha256: cand.receiptSha256,
			...(cand.runId ? { runId: cand.runId } : {}),
			...(cand.commit ? { commit: cand.commit } : {}),
			thumbUrl: `${publicPrefix}/${thumbFile}`,
			fullUrl: `${publicPrefix}/${fullFile}`
		};
	}

	writeFileSync(outManifestPath, JSON.stringify(manifest, null, 2) + '\n', 'utf8');
	return manifest;
}

/** Packaging gate: fails if any required page/component has no preview or any WebP file is missing. */
export function verifyPartPreviewCoverage(options: {
	manifest: PartPreviewManifest;
	outAssetsDir: string;
	publicPrefix?: string;
	requiredParts?: readonly string[];
}): { ok: boolean; errors: string[] } {
	const errors: string[] = [];
	const prefix = (options.publicPrefix ?? '/part-previews').replace(/\/+$/, '') + '/';
	const required = options.requiredParts ?? [];
	for (const part of required) {
		if (!options.manifest[part]) {
			errors.push(`Missing preview for required page/component tile: ${part}`);
		}
	}
	for (const [part, entry] of Object.entries(options.manifest)) {
		if (!/^[a-f0-9]{64}$/.test(entry.sha256)) {
			errors.push(`${part}: invalid image sha256`);
		}
		if (!/^[a-f0-9]{64}$/.test(entry.receiptSha256)) {
			errors.push(`${part}: missing or invalid receiptSha256`);
		}
		for (const url of [entry.thumbUrl, entry.fullUrl]) {
			if (!url.startsWith(prefix)) {
				errors.push(`${part}: unexpected preview URL "${url}"`);
				continue;
			}
			const filePath = join(options.outAssetsDir, url.slice(prefix.length));
			const st = statSync(filePath, { throwIfNoEntry: false });
			if (!st || !st.isFile() || st.size === 0) {
				errors.push(`${part}: missing or empty preview asset ${filePath}`);
			}
		}
	}
	return { ok: errors.length === 0, errors };
}

if (import.meta.main) {
	const args = process.argv.slice(2);
	const checkOnly = args.includes('--check');
	const listPaths: string[] = [];
	const requiredParts: string[] = [];
	for (let i = 0; i < args.length; i += 1) {
		if (args[i] === '--receipts-list' && args[i + 1]) {
			listPaths.push(args[++i]);
		} else if (args[i] === '--require-parts' && args[i + 1]) {
			requiredParts.push(
				...args[++i]
					.split(',')
					.map((s) => s.trim())
					.filter(Boolean)
			);
		}
	}
	const root = process.cwd();
	const outAssetsDir = resolve(join(root, 'packages/hub/static/part-previews'));
	const manifest = await collectPartPreviews({
		...(listPaths.length ? { acceptedLists: listPaths } : {})
	});
	const pagesAndComponents = Object.values(manifest).filter((m) => m.scenario === 'populated').length;
	const factories = Object.values(manifest).filter((m) => m.scenario === 'plan-sheet').length;
	console.log(
		`Collected ${Object.keys(manifest).length} preview(s) (${pagesAndComponents} pages/components + ${factories} factory plan sheets)`
	);
	if (checkOnly || requiredParts.length > 0) {
		const gate = verifyPartPreviewCoverage({ manifest, outAssetsDir, requiredParts });
		if (!gate.ok) {
			for (const err of gate.errors) console.error('PREVIEW_GATE_FAILED:', err);
			process.exit(1);
		}
		console.log('Preview packaging check PASSED (0 missing assets/tiles).');
	}
}
