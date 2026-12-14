// Collect ONLY accepted TestFactory page/component previews and factory plan sheets
// into content-hashed static WebP files (480x360 4:3 thumbs + full-size detail WebPs)
// plus partPreviewManifest.json with receiptSha256.
// - Pages: cropped to content block (+32px air); HubPagesShell keeps full page.
// - Components: rendered inside their accepted page at 2x and clipped to first
//   [data-part="<Component>"] (+24px air on page background).
// - Factories: top 4:3 slice of designs/factories/<Factory>/sheet.png (<40 KB thumb).
// - Packaging gate (--check): unique image per part, >=2 KB, thumb <=40 KB, >=2% non-bg pixels.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
	existsSync,
	mkdirSync,
	readdirSync,
	readFileSync,
	rmSync,
	statSync,
	writeFileSync
} from 'node:fs';
import { dirname, join, resolve, basename } from 'node:path';
import sharp from 'sharp';
import { compile } from 'svelte/compiler';
import { loadChromium } from '../../../src/services/planning-collaboration/design-canvas-service/loadChromium';
import { uiRuntime } from '../../../src/commands/development-tooling/factory-command/factoryRunUiRuntime';
import { addReusedPlanModules } from '../../../src/commands/development-tooling/factory-command/factoryRunUiReusedModules';
import { collectReceiptPathsUnder, parseVerifiedReceipt } from '../../../src/commands/development-tooling/factory-command/v7PreviewReceipt';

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

const DEFAULT_DEPLOY_MD = 'output/v9-trial/DEPLOY.md';
const DEFAULT_ACCEPTED_LISTS = [
	'output/ember/opus/accepted/v11.txt',
	'output/ember/opus/accepted/v12.txt'
];

const HUB_LIGHT_BG = { r: 242, g: 239, b: 227, alpha: 1 }; // #f2efe3
const THUMB_W = 480;
const THUMB_H = 360; // 4:3
const MIN_FILE_BYTES = 2048;
const MAX_THUMB_BYTES = 40 * 1024;
const MIN_NON_BG_RATIO = 0.02;

export type AcceptedBuildEntry = {
	pageKey: string;
	pageDir: string;
	runId: string;
	commit?: string;
};

const LEGACY_PAGE_FACTORY_RE =
	/^(?:Agents|Home|Hub[A-Za-z]+|NeedsYou[A-Za-z]+|Plans|ProjectDetail|Reminders|Sync|TaskDetail|Tasks|Vault|VaultRequests)Factory$|^UiDesign$/;

export function loadAcceptedBuilds(
	root: string,
	buildsDir: string,
	deployMdPath: string,
	acceptedLists: readonly string[]
): Map<string, AcceptedBuildEntry> {
	const map = new Map<string, AcceptedBuildEntry>();
	// 0. Passed Home baseline (014534) if not overridden by DEPLOY.md / v11.txt / v12.txt
	const homeFallbackDir = join(buildsDir, '014534', 'Home');
	if (existsSync(join(homeFallbackDir, 'run-receipt.json'))) {
		map.set('Home', { pageKey: 'Home', pageDir: homeFallbackDir, runId: '014534' });
	}
	// 1. Baseline from DEPLOY.md table (only PASSED rows with real receipt path)
	const resolvedDeploy = resolve(root, deployMdPath);
	if (existsSync(resolvedDeploy)) {
		for (const line of readFileSync(resolvedDeploy, 'utf8').split(/\r?\n/)) {
			if (!line.startsWith('|')) continue;
			const cols = line.split('|').map((c) => c.trim());
			if (cols.length < 8) continue;
			const pageKey = cols[1];
			const status = cols[3];
			const receiptPath = cols[7];
			if (status !== 'PASSED' || !receiptPath || !receiptPath.endsWith('run-receipt.json')) continue;
			if (!existsSync(receiptPath)) continue;
			const pageDir = dirname(receiptPath);
			const m = /builds\/(\d{6})\//.exec(receiptPath);
			map.set(pageKey, { pageKey, pageDir, runId: m?.[1] ?? 'accepted' });
		}
	}
	// 2. Overrides from v11.txt, v12.txt in order
	for (const listPath of acceptedLists) {
		const resolvedList = resolve(root, listPath);
		if (!existsSync(resolvedList)) continue;
		for (const raw of readFileSync(resolvedList, 'utf8').split(/\r?\n/)) {
			const line = raw.trim();
			if (!line || line.startsWith('#')) continue;
			const parts = line.split(/\s+/);
			if (parts.length < 2) continue;
			const [pageKey, runId, commit] = parts;
			if (!/^\d{6}$/.test(runId)) continue;
			const pageDir = join(buildsDir, runId, pageKey);
			if (!existsSync(join(pageDir, 'run-receipt.json'))) continue;
			map.set(pageKey, { pageKey, pageDir, runId, ...(commit ? { commit } : {}) });
		}
	}
	return map;
}

/** Measure the fraction of pixels in a WebP/PNG buffer that differ clearly from its background. */
export async function measureNonBackgroundRatio(imgBytes: Buffer): Promise<number> {
	const { data, info } = await sharp(imgBytes)
		.ensureAlpha()
		.raw()
		.toBuffer({ resolveWithObject: true });
	const total = info.width * info.height;
	if (!total) return 0;
	// Sample top-left corner (2,2) as background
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
async function cropPageToContent(pngBytes: Buffer, airPx = 32): Promise<Buffer> {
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

async function encodeThumbUnderCap(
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
			if (crisp.length <= MAX_THUMB_BYTES) return crisp;
			return buf;
		}
		if (quality === 36) return buf;
	}
	return sharp(sourceBytes).resize(resizeOpts).webp({ quality: 36 }).toBuffer();
}

function loadHubThemeCss(root: string): string {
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

/** Render accepted pages at 2x in headless Chromium and clip each child [data-part="<Component>"] (+24px air). */
async function renderComponentClipsFromAcceptedPages(
	root: string,
	accepted: Map<string, AcceptedBuildEntry>,
	componentTargets: Array<{ component: string; build: AcceptedBuildEntry; receiptSha256: string }>
): Promise<Map<string, { pngBytes: Buffer; receiptSha256: string; runId: string; commit?: string }>> {
	const results = new Map<string, { pngBytes: Buffer; receiptSha256: string; runId: string; commit?: string }>();
	if (!componentTargets.length) return results;

	// Group components by their owning page build
	const byPageDir = new Map<string, { build: AcceptedBuildEntry; receiptSha256: string; components: string[] }>();
	for (const item of componentTargets) {
		const existing = byPageDir.get(item.build.pageDir);
		if (existing) existing.components.push(item.component);
		else byPageDir.set(item.build.pageDir, { build: item.build, receiptSha256: item.receiptSha256, components: [item.component] });
	}

	const baseCss = loadHubThemeCss(root);
	const chromium = await loadChromium(root);
	const browser = await chromium.launch({ chromiumSandbox: true });
	const ORIGIN = 'https://candidate.invalid';

	try {
		for (const { build, receiptSha256, components } of byPageDir.values()) {
			const stdoutPath = join(build.pageDir, 'stdout.json');
			const wiringPath = join(build.pageDir, 'ui-wiring.json');
			if (!existsSync(wiringPath)) continue;
			const out = existsSync(stdoutPath) ? JSON.parse(readFileSync(stdoutPath, 'utf8')) : {};
			let files: Array<{ path: string; content: string }> = [];
			const candidatePaths = collectReceiptPathsUnder(build.pageDir);
			const passedReceipts = candidatePaths
				.map((p) => {
					try {
						return parseVerifiedReceipt(build.pageKey, p, build.runId, true);
					} catch {
						return null;
					}
				})
				.filter((r): r is NonNullable<typeof r> => Boolean(r))
				.sort((a, b) => b.mtimeMs - a.mtimeMs);
			const chosen =
				(build.commit
					? passedReceipts.find((r) => r.codeSha256.toLowerCase().startsWith(build.commit!.toLowerCase()))
					: null) ?? passedReceipts[0];
			if (chosen?.files?.length) {
				files = chosen.files;
			} else {
				const modAct = [...(out.actions ?? [])]
					.reverse()
					.find((a: { stepId?: string; request?: { part?: string } }) => a.stepId === 'run-module-unit-tests' && a.request?.part);
				if (!modAct) continue;
				files = JSON.parse(modAct.request.part).files ?? [];
			}
			const pageFile =
				files.find((f) => f.path.includes('/pages/')) ??
				files.find((f) => /Page\.svelte$/.test(f.path)) ??
				files[0];
			if (!pageFile) continue;

			const wiring = JSON.parse(readFileSync(wiringPath, 'utf8'));
			const pop = (wiring.states ?? []).find((s: { name?: string }) => s.name === 'populated');
			const fp = pop?.fixtureProps ?? {};
			const props = fp[pageFile.path] ?? Object.values(fp)[0] ?? {};

			const modules = new Map<string, string>();
			for (const f of files) {
				try {
					modules.set('/' + f.path, compile(f.content, { filename: f.path, modernAst: true, css: 'injected' }).js.code);
				} catch {
					// skip uncompilable auxiliary file
				}
			}
			const planCommit = out.reusedComponents?.[0]?.commit;
			if (planCommit) addReusedPlanModules(root, planCommit, modules);
			const localHead = execFileSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
			addReusedPlanModules(root, localHead, modules);
			const phRel = 'packages/reports/src/built/components/PageHeading.svelte';
			if (!modules.has('/' + phRel)) {
				let phSrc = existsSync(join(root, phRel)) ? readFileSync(join(root, phRel), 'utf8') : '';
				if (!phSrc) {
					const phBuild = accepted.get('PageHeading');
					if (phBuild && existsSync(join(phBuild.pageDir, 'stdout.json'))) {
						const phOut = JSON.parse(readFileSync(join(phBuild.pageDir, 'stdout.json'), 'utf8'));
						const phAct = [...(phOut.actions ?? [])]
							.reverse()
							.find((a: { stepId?: string; request?: { part?: string } }) => a.stepId === 'run-module-unit-tests' && a.request?.part);
						const phFiles: Array<{ path: string; content: string }> = phAct ? JSON.parse(phAct.request.part).files ?? [] : [];
						phSrc = phFiles.find((f) => f.path === phRel)?.content ?? '';
					}
				}
				if (phSrc) {
					modules.set(
						'/' + phRel,
						compile(phSrc, { filename: phRel, modernAst: true, css: 'injected' }).js.code
					);
				}
			}
			const imports = await uiRuntime('preview-clip', modules);
			const safeProps = JSON.stringify(props);
			modules.set(
				'/mount.js',
				`import { mount } from "svelte"; import App from "/${pageFile.path}";
				const raw = ${safeProps};
				const props = new Proxy(raw, { get(t, k) { return k in t ? t[k] : () => {}; } });
				mount(App, { target: document.getElementById("root"), props });`
			);
			modules.set(
				'/',
				`<!doctype html><html data-theme="light"><head>
				<style>
					${baseCss}
					html, body { margin: 0; padding: 32px; background: var(--hx-color-background, #f2efe3); color: var(--hx-color-text, #0d1a26); font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif; }
				</style>
				<script type="importmap">${imports}</script>
				</head><body><div id="root"></div><script type="module" src="/mount.js"></script></body></html>`
			);

			const ctx = await browser.newContext({
				offline: true,
				viewport: { width: 1440, height: 1200 },
				deviceScaleFactor: 2
			});
			await ctx.route('**/*', (route) => {
				const u = new URL(route.request().url());
				if (u.origin !== ORIGIN) return route.abort();
				const body = modules.get(u.pathname);
				if (body) {
					return route.fulfill({
						contentType: u.pathname === '/' ? 'text/html; charset=utf-8' : 'text/javascript; charset=utf-8',
						body
					});
				}
				return route.abort();
			});
			const page = await ctx.newPage();
			try {
				await page.goto(ORIGIN + '/', { waitUntil: 'load' });
				await page.waitForTimeout(120);
				const WIDE_STRIP_COMPONENTS = new Set(['AskCard', 'ReminderCard']);
				for (const comp of components) {
					const isWideStrip = WIDE_STRIP_COMPONENTS.has(comp);
					await page.setViewportSize(isWideStrip ? { width: 640, height: 900 } : { width: 1440, height: 1200 });
					await page.waitForTimeout(80);
					const box = await page.evaluate((partName) => {
						const rawEl = document.querySelector(`[data-part="${partName}"]`) as HTMLElement | null;
						if (!rawEl) return null;
						const rawRect = rawEl.getBoundingClientRect();
						const el =
							rawRect.height < 36
								? ((rawEl.closest('li.status-card, article, .hx-card, .ny-tile') as HTMLElement | null) ?? rawEl)
								: rawEl;
						// Hide neighbor cards/items so no sliver of a neighbor enters the +24px air margin
						const hidden: Array<{ node: HTMLElement; prev: string }> = [];
						for (const other of Array.from(document.querySelectorAll(`[data-part="${partName}"], article, li`))) {
							const h = other as HTMLElement;
							if (h === el || h.contains(el) || el.contains(h)) continue;
							hidden.push({ node: h, prev: h.style.visibility });
							h.style.visibility = 'hidden';
						}
						(window as unknown as { __restoreHidden?: () => void }).__restoreHidden = () => {
							for (const { node, prev } of hidden) node.style.visibility = prev;
						};
						const r = el.getBoundingClientRect();
						if (r.width < 12 || r.height < 12) return null;
						let minL = r.left;
						let minT = r.top;
						let maxR = r.right;
						let maxB = r.bottom;
						for (const desc of Array.from(el.querySelectorAll('*'))) {
							const cs = getComputedStyle(desc);
							if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) <= 0) continue;
							const hasBg = cs.backgroundColor !== 'rgba(0, 0, 0, 0)' && cs.backgroundColor !== 'transparent';
							const hasBorder =
								parseFloat(cs.borderTopWidth) > 0 ||
								parseFloat(cs.borderRightWidth) > 0 ||
								parseFloat(cs.borderBottomWidth) > 0 ||
								parseFloat(cs.borderLeftWidth) > 0;
							const tag = desc.tagName.toLowerCase();
							if (!hasBg && !hasBorder && tag !== 'img' && tag !== 'svg' && tag !== 'button') continue;
							const dr = desc.getBoundingClientRect();
							if (dr.width <= 0 || dr.height <= 0) continue;
							if (dr.left < minL) minL = dr.left;
							if (dr.top < minT) minT = dr.top;
							if (dr.right > maxR) maxR = dr.right;
							if (dr.bottom > maxB) maxB = dr.bottom;
						}
						return { x: minL, y: minT, width: maxR - minL, height: maxB - minT };
					}, comp);
					if (!box) {
						await page.evaluate(() => (window as unknown as { __restoreHidden?: () => void }).__restoreHidden?.());
						continue;
					}
					const air = isWideStrip ? 10 : 24;
					const vpW = isWideStrip ? 640 : 1440;
					const vpH = isWideStrip ? 900 : 1200;
					const x = Math.max(0, Math.floor(box.x - air));
					const y = Math.max(0, Math.floor(box.y - air));
					const w = Math.min(vpW - x, Math.ceil(box.width + air * 2));
					const h = Math.min(vpH - y, Math.ceil(box.height + air * 2));
					const pngBytes = await page.screenshot({ type: 'png', clip: { x, y, width: w, height: h } });
					await page.evaluate(() => (window as unknown as { __restoreHidden?: () => void }).__restoreHidden?.());
					results.set(comp, { pngBytes, receiptSha256, runId: build.runId, commit: build.commit });
				}
			} finally {
				await ctx.close();
			}
		}
	} finally {
		await browser.close();
	}
	return results;
}

/** Collect accepted page/component previews & factory plan sheets, remove stale unused WebPs. */
/**
 * Resolve the proof-artifacts directory for a receipt, preferring the retaken
 * `<build>/proof-artifacts-topleft` sidecar when its `index.json` `bundleSha256`
 * matches the accepted bundle hash; otherwise falls back to `proof-artifacts`.
 */
export function resolveProofDirForReceipt(receiptPath: string, acceptedHash?: string): string {
	const want = (acceptedHash ?? '').trim().toLowerCase();
	const checkSidecar = (dir: string): string | null => {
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
	};
	let curDir = dirname(receiptPath);
	let fallback = '';
	while (true) {
		const sidecar = checkSidecar(curDir);
		if (sidecar) return sidecar;
		const candidate = join(curDir, 'proof-artifacts');
		if (!fallback && existsSync(candidate)) fallback = candidate;
		if (!basename(curDir).startsWith('resume-')) break;
		const parent = dirname(curDir);
		if (parent === curDir) break;
		curDir = parent;
	}
	return fallback;
}

export async function collectPartPreviews(
	options: {
		root?: string;
		buildsDir?: string;
		deployMdPath?: string;
		outAssetsDir?: string;
		outManifestPath?: string;
		publicPrefix?: string;
		acceptedLists?: readonly string[];
		includeFactories?: boolean;
		contactSheetPath?: string;
	} = {}
): Promise<PartPreviewManifest> {
	const root = resolve(options.root ?? process.cwd());
	const buildsDir = resolve(options.buildsDir ?? join(root, 'output/ember/opus/builds'));
	const deployMdPath = options.deployMdPath ?? DEFAULT_DEPLOY_MD;
	const outAssetsDir = resolve(options.outAssetsDir ?? join(root, 'packages/hub/static/part-previews'));
	const outManifestPath = resolve(
		options.outManifestPath ?? join(root, 'packages/hub/src/lib/generated/partPreviewManifest.json')
	);
	const publicPrefix = (options.publicPrefix ?? '/part-previews').replace(/\/+$/, '');
	const acceptedLists = options.acceptedLists ?? DEFAULT_ACCEPTED_LISTS;
	mkdirSync(outAssetsDir, { recursive: true });
	mkdirSync(dirname(outManifestPath), { recursive: true });

	const accepted = loadAcceptedBuilds(root, buildsDir, deployMdPath, acceptedLists);
	const manifest: PartPreviewManifest = {};
	const usedFiles = new Set<string>();
	const componentTargets: Array<{ component: string; build: AcceptedBuildEntry; receiptSha256: string }> = [];

	const writePair = async (
		part: string,
		fullSourcePng: Buffer,
		thumbMode: 'cover-nw' | 'contain-bg',
		meta: { scenario: string; state: string; viewport: string; receiptSha256: string; runId?: string; commit?: string }
	) => {
		const thumbBuf = await encodeThumbUnderCap(fullSourcePng, thumbMode);
		const fullBuf = await sharp(fullSourcePng).webp({ quality: 85 }).toBuffer();
		const hash = sha256(thumbBuf);
		const tag = hash.slice(0, 12);
		const thumbFile = `${tag}-thumb.webp`;
		const fullFile = `${tag}-full.webp`;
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

	// 1. Accepted pages (cropped to content block + 32px air; HubPagesShell keeps whole page)
	for (const build of accepted.values()) {
		const candidatePaths = collectReceiptPathsUnder(build.pageDir);
		const passedCandidates = candidatePaths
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
		if (!chosen) continue;
		const receiptSha256 = sha256(chosen.rawBytes);
		const commit = build.commit ?? chosen.parsed.landedCommit ?? chosen.parsed.commit;
		const proofDir = resolveProofDirForReceipt(chosen.path, chosen.verified?.codeSha256 ?? build.commit);
		if (!proofDir || !existsSync(proofDir)) continue;

		for (const part of readdirSync(proofDir).sort()) {
			if (/Factory$/i.test(part)) continue;
			const pngPath = join(proofDir, part, 'populated', 'desktop.png');
			if (!existsSync(pngPath)) continue;
			const isPageOrShell =
				part === 'HubPagesShell' ||
				part.endsWith('Page') ||
				(/^Project[A-Z]/.test(part) && !part.endsWith('Card'));
			if (isPageOrShell) {
				const rawPng = readFileSync(pngPath);
				const cropped = part === 'HubPagesShell' ? rawPng : await cropPageToContent(rawPng, 32);
				await writePair(part, cropped, part === 'HubPagesShell' ? 'cover-nw' : 'contain-bg', {
					scenario: 'populated',
					state: 'populated',
					viewport: 'desktop',
					receiptSha256,
					runId: build.runId,
					commit
				});
			} else if (part === 'PageHeading') {
				const rawPng = readFileSync(pngPath);
				const cropped = await cropPageToContent(rawPng, 24);
				await writePair(part, cropped, 'contain-bg', {
					scenario: 'populated',
					state: 'populated',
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

	// 2. Child components clipped at 2x directly from their rendered accepted pages
	const clippedComponents = await renderComponentClipsFromAcceptedPages(root, accepted, componentTargets);
	for (const [comp, clip] of [...clippedComponents.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
		await writePair(comp, clip.pngBytes, 'contain-bg', {
			scenario: 'populated',
			state: 'populated',
			viewport: 'desktop',
			receiptSha256: clip.receiptSha256,
			runId: clip.runId,
			commit: clip.commit
		});
	}

	// 3. Factory plan sheets — top 4:3 slice only (never 390x9233), thumb < 40 KB
	if (options.includeFactories !== false) {
		const factoriesDir = join(root, 'designs', 'factories');
		if (existsSync(factoriesDir)) {
			for (const name of readdirSync(factoriesDir).sort()) {
				if (manifest[name] || LEGACY_PAGE_FACTORY_RE.test(name)) continue;
				const dir = join(factoriesDir, name);
				if (!statSync(dir, { throwIfNoEntry: false })?.isDirectory()) continue;
				const sheetPath = join(dir, 'sheet.png');
				if (!existsSync(sheetPath)) continue;
				const receiptSource =
					['receipt.json', 'approved.json', 'factory.json']
						.map((f) => join(dir, f))
						.find((p) => existsSync(p)) ?? sheetPath;
				const receiptSha256 = sha256(readFileSync(receiptSource));
				const rawSheet = readFileSync(sheetPath);
				const meta = await sharp(rawSheet).metadata();
				const sw = meta.width ?? 800;
				const sh = meta.height ?? 600;
				const topH = Math.min(sh, Math.max(Math.round(sw * 0.75), 360));
				const topSlice = await sharp(rawSheet)
					.extract({ left: 0, top: 0, width: sw, height: topH })
					.png()
					.toBuffer();
				await writePair(name, topSlice, 'cover-nw', {
					scenario: 'plan-sheet',
					state: 'plan-sheet',
					viewport: 'sheet',
					receiptSha256
				});
			}
		}
	}

	// 4. Remove unused WebP files in outAssetsDir (preserve committed sample-*.webp fixtures)
	for (const file of readdirSync(outAssetsDir)) {
		if (file.endsWith('.webp') && !file.startsWith('sample-') && !usedFiles.has(file)) {
			rmSync(join(outAssetsDir, file), { force: true });
		}
	}

	// Sort manifest keys deterministically
	const sortedManifest: PartPreviewManifest = {};
	for (const key of Object.keys(manifest).sort()) {
		sortedManifest[key] = manifest[key];
	}
	writeFileSync(outManifestPath, JSON.stringify(sortedManifest, null, 2) + '\n', 'utf8');

	if (options.contactSheetPath) {
		await buildContactSheet(sortedManifest, outAssetsDir, publicPrefix, resolve(root, options.contactSheetPath));
	}
	return sortedManifest;
}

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
	const cols = 6;
	const tileW = 240;
	const tileH = 180;
	const labelH = 26;
	const pad = 12;
	const cellW = tileW + pad;
	const cellH = tileH + labelH + pad;
	const rows = Math.max(1, Math.ceil(entries.length / cols));
	const sheetW = cols * cellW + pad;
	const sheetH = rows * cellH + pad;
	const prefix = publicPrefix.replace(/\/+$/, '') + '/';

	const composites: sharp.OverlayOptions[] = [];
	for (let i = 0; i < entries.length; i += 1) {
		const [name, entry] = entries[i];
		const col = i % cols;
		const row = Math.floor(i / cols);
		const left = pad + col * cellW;
		const top = pad + row * cellH;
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
		if (!/^[a-f0-9]{64}$/.test(entry.sha256)) {
			errors.push(`${part}: invalid image sha256`);
		}
		if (!/^[a-f0-9]{64}$/.test(entry.receiptSha256)) {
			errors.push(`${part}: missing or invalid receiptSha256`);
		}
		const prevOwner = seenSha.get(entry.sha256);
		if (prevOwner) {
			errors.push(`${part}: shares duplicate picture sha256 with ${prevOwner}`);
		} else {
			seenSha.set(entry.sha256, part);
		}
		for (const [kind, url] of [
			['thumb', entry.thumbUrl],
			['full', entry.fullUrl]
		] as const) {
			if (!url.startsWith(prefix)) {
				errors.push(`${part}: unexpected ${kind} URL "${url}"`);
				continue;
			}
			const filePath = join(options.outAssetsDir, url.slice(prefix.length));
			const st = statSync(filePath, { throwIfNoEntry: false });
			if (!st || !st.isFile()) {
				errors.push(`${part}: missing ${kind} asset ${filePath}`);
				continue;
			}
			if (st.size < MIN_FILE_BYTES) {
				errors.push(`${part}: ${kind} asset too small (${st.size} B < ${MIN_FILE_BYTES} B)`);
			}
			if (kind === 'thumb') {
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
					errors.push(
						`${part}: thumb is mostly blank (${(ratio * 100).toFixed(2)}% non-background pixels < 2%)`
					);
				}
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
	let contactSheetPath: string | undefined;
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
		} else if (args[i] === '--contact-sheet' && args[i + 1]) {
			contactSheetPath = args[++i];
		}
	}
	const root = process.cwd();
	const outAssetsDir = resolve(join(root, 'packages/hub/static/part-previews'));
	const manifest = await collectPartPreviews({
		...(listPaths.length ? { acceptedLists: listPaths } : {}),
		...(contactSheetPath ? { contactSheetPath } : {})
	});
	const pagesAndComponents = Object.values(manifest).filter((m) => m.scenario === 'populated').length;
	const factories = Object.values(manifest).filter((m) => m.scenario === 'plan-sheet').length;
	console.log(
		`Collected ${Object.keys(manifest).length} preview(s) (${pagesAndComponents} accepted pages/components + ${factories} factory plan sheets)`
	);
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
