import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import type {
	CollectedJudgeImages,
	JudgeImageProof,
	JudgeImageProofEntry
} from './factoryRunUiJudgeImages.types';
import { findAcceptedReferenceImages } from './uiWiringAcceptedBaseline';

const MAX_JUDGE_IMAGE_EDGE = 3200;
const SKIP_WORD_RE =
	/^(?:class|style|div|span|section|article|button|svelte|script|true|false|null|undefined|width|height|flex|grid|auto|none|solid|rgba)$/i;

function failVision(code: string, message: string): never {
	throw Object.assign(new Error(`${code}: ${message}`), { code });
}

function isRecord(v: unknown): v is Record<string, unknown> {
	return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

function pngDimensions(bytes: Buffer): { width: number; height: number } {
	if (bytes.length < 24 || bytes.readUInt32BE(0) !== 0x89504e47) return { width: 0, height: 0 };
	return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

function maybeScaleForJudge(srcPath: string, width: number, height: number): string {
	if (Math.max(width, height) <= MAX_JUDGE_IMAGE_EDGE || process.platform !== 'darwin') return srcPath;
	try {
		const outPath = join(mkdtempSync(join(tmpdir(), 'harness-judge-img-')), basename(srcPath));
		copyFileSync(srcPath, outPath);
		execFileSync('sips', ['--resampleHeightWidthMax', String(MAX_JUDGE_IMAGE_EDGE), outPath], {
			stdio: 'ignore',
			timeout: 15_000
		});
		return existsSync(outPath) ? outPath : srcPath;
	} catch {
		return srcPath;
	}
}

export function readVerifiedImage(
	filePath: string,
	expectedSha: string | undefined,
	meta: { viewport: string; kind: 'full' | 'viewport' | 'reference'; part: string; state: string }
): JudgeImageProofEntry {
	if (!existsSync(filePath)) failVision('EYE_REVIEW_NO_IMAGES', `Judge screenshot missing on disk: ${filePath}`);
	const origBytes = readFileSync(filePath);
	if (expectedSha && createHash('sha256').update(origBytes).digest('hex') !== expectedSha) {
		failVision('EYE_REVIEW_NO_IMAGES', `Judge screenshot digest mismatch for ${filePath}`);
	}
	const dims = pngDimensions(origBytes);
	const sendPath = maybeScaleForJudge(filePath, dims.width, dims.height);
	const sendBytes = sendPath === filePath ? origBytes : readFileSync(sendPath);
	const sendDims = sendPath === filePath ? dims : pngDimensions(sendBytes);
	return {
		path: sendPath,
		sha256: createHash('sha256').update(sendBytes).digest('hex'),
		width: sendDims.width,
		height: sendDims.height,
		...meta
	};
}

function addTokens(out: Set<string>, text: unknown): void {
	if (typeof text !== 'string') return;
	for (const word of text.replace(/<[^>]+>/g, ' ').split(/[^A-Za-z0-9_-]+/)) {
		if (word.length >= 4 && !SKIP_WORD_RE.test(word)) out.add(word.toLowerCase());
	}
}

function collectKnownTextsFromFacts(facts: Record<string, unknown>): string[] {
	const out = new Set<string>();
	const results = Array.isArray(facts['part-tester-results']) ? facts['part-tester-results'] : [];
	for (const row of results.filter(isRecord)) {
		const dom = isRecord(row.domAudit) ? row.domAudit : undefined;
		if (Array.isArray(dom?.visibleTexts)) dom.visibleTexts.forEach((t) => addTokens(out, t));
		addTokens(out, dom?.rootText);
	}
	if (Array.isArray(facts['design-sections'])) facts['design-sections'].forEach((s) => addTokens(out, s));
	if (typeof facts['ui-part-code'] === 'string') {
		for (const m of facts['ui-part-code'].matchAll(/>([^<>{}\n]{4,60})</g)) addTokens(out, m[1]);
	}
	return [...out];
}

function pushIfNew(
	filePath: string,
	expectedSha: unknown,
	meta: { viewport: string; kind: 'full' | 'viewport' | 'reference'; part: string; state: string },
	seen: Set<string>,
	images: JudgeImageProofEntry[]
): void {
	if (!filePath || seen.has(filePath)) return;
	seen.add(filePath);
	images.push(readVerifiedImage(filePath, typeof expectedSha === 'string' ? expectedSha : undefined, meta));
}

function pushShotImages(
	part: string,
	shot: Record<string, unknown>,
	seen: Set<string>,
	images: JudgeImageProofEntry[]
): void {
	const viewport = String(shot.viewport ?? shot.width ?? 'unknown');
	const state = String(shot.state ?? 'populated');
	const fullPath = typeof shot.fullPagePath === 'string' ? shot.fullPagePath.trim() : '';
	const vpPath = typeof shot.path === 'string' ? shot.path.trim() : '';
	const fullH = typeof shot.fullPageHeight === 'number' ? shot.fullPageHeight : 0;
	const vpH = typeof shot.height === 'number' ? shot.height : 0;
	const needsViewportToo = /widget|dialog|modal|sheet/i.test(part) || (viewport === 'phone' && fullH > vpH + 40);
	pushIfNew(fullPath, shot.fullPageSha256, { viewport, kind: 'full', part, state }, seen, images);
	if (!fullPath || needsViewportToo) {
		pushIfNew(vpPath, shot.sha256, { viewport, kind: 'viewport', part, state }, seen, images);
	}
}

export function collectJudgeImagesFromFacts(
	facts: Record<string, unknown>,
	root = process.cwd()
): CollectedJudgeImages {
	const images: JudgeImageProofEntry[] = [];
	const layoutHints: string[] = [];
	const seen = new Set<string>();
	const seenParts = new Set<string>();
	const results = Array.isArray(facts['part-tester-results']) ? facts['part-tester-results'] : [];
	for (const row of results.filter(isRecord)) {
		const part = String(row.part ?? 'part');
		seenParts.add(part);
		const dom = isRecord(row.domAudit) ? row.domAudit : undefined;
		const hints = Array.isArray(dom?.layoutHints) ? dom.layoutHints : [];
		hints.filter((h): h is string => typeof h === 'string' && h.trim().length > 0).forEach((h) => layoutHints.push(h.trim()));
		const shots = Array.isArray(row.screenshots) ? row.screenshots : [];
		shots.filter(isRecord).forEach((shot) => pushShotImages(part, shot, seen, images));
	}
	for (const part of seenParts) {
		for (const ref of findAcceptedReferenceImages(root, part)) {
			pushIfNew(
				ref.path,
				undefined,
				{ viewport: ref.viewport, kind: 'reference', part, state: 'accepted-reference' },
				seen,
				images
			);
		}
	}
	return { imagePaths: images.map((i) => i.path), images, knownTexts: collectKnownTextsFromFacts(facts), layoutHints };
}

export function buildJudgeVisionPromptSection(
	images: readonly JudgeImageProofEntry[],
	layoutHints: readonly string[]
): string {
	const hasReference = images.some((img) => img.kind === 'reference');
	const lines = [
		'ATTACHED SCREENSHOT IMAGES (you MUST inspect EVERY image below before judging):',
		...images.map(
			(img, i) => `  [${i + 1}] ${img.part} (${img.state}, ${img.viewport} ${img.kind}, ${img.width}x${img.height}): ${img.path}`
		),
		...(hasReference
			? [
					'ACCEPTED VERSION REFERENCE COMPARISON (MANDATORY at ALL three sizes: desktop, tablet, phone): Compare every new screenshot against the attached accepted-reference image at the same viewport. Missing areas, moved main controls (logo, Work/Personal switch, chat button, navigation controls), or different colours/tokens not explicitly requested by the plan or findings MUST be reported as structured visualFailures at EVERY affected size.'
				]
			: []),
		'MANDATORY ANTI-BLINDNESS CHECK: Include "visibleDetails": string[] in part-review-result with ONE concrete visible text/element you actually read from EACH attached image above. Missing or fabricated visibleDetails fails the review closed.',
		'CONCRETE VISUAL FAULTS TO CHECK IN EVERY IMAGE (fail with structured visualFailures if seen):',
		'- Large unexplained blank vertical void on phone (e.g. flex-basis turning into height in a column layout and pushing inputs/buttons off-screen).',
		'- Unintended indented lists (default browser ul/ol padding-left shifting items right of their heading).',
		'- Broken words or identifiers wrapped mid-word inside tables while adjacent columns have spare width.',
		'- Non-control badges/labels stretched to 44px height on phone (only interactive buttons/links need 44px touch targets).',
		'- Uneven breadcrumb gaps, wrapped lines starting with "·", "|", or ",", or a lonely "/" left at the end of a wrapped breadcrumb line (note: "/" at the start of the new line in a wrapped breadcrumb is acceptable; never fail a breadcrumb for leading "/").',
		'- Cut/clipped pictures, broken image frames, text or code cut off at the edge without a visible way to scroll (scrollbar/affordance or wrapping) = finding, or text with a visible space before ":", ",", ".", "%" or glued dashes like "Page— page".',
		'- Misaligned vertical centres inside align-items:center rows (e.g. date/pill sitting lower than title due to margin-top) or uneven top/bottom inner spacing across rows of the same list.'
	];
	if (layoutHints.length) lines.push('AUTOMATED LAYOUT HINTS (inspect closely in the screenshots):', ...layoutHints.map((h) => `- ${h}`));
	return `\n${lines.join('\n')}\n`;
}

function extractVisibleDetails(data: unknown): string[] {
	if (!isRecord(data)) return [];
	const review = isRecord(data['part-review-result']) ? data['part-review-result'] : data;
	const out: string[] = [];
	const pushFrom = (arr: unknown) => {
		if (!Array.isArray(arr)) return;
		for (const item of arr) {
			if (typeof item === 'string' && item.trim()) out.push(item.trim());
			else if (isRecord(item) && typeof item.detail === 'string' && item.detail.trim()) out.push(item.detail.trim());
		}
	};
	pushFrom(review.visibleDetails);
	if (Array.isArray(review.results)) review.results.filter(isRecord).forEach((r) => pushFrom(r.visibleDetails));
	return out;
}

export function verifyJudgeVisionProof(opts: {
	model: string;
	images: readonly JudgeImageProofEntry[];
	data: unknown;
	knownTexts: readonly string[];
}): JudgeImageProof {
	if (!opts.images.length) failVision('EYE_REVIEW_NO_IMAGES', 'Eye review judge received 0 images; failing closed.');
	const details = extractVisibleDetails(opts.data);
	if (!details.length) {
		failVision('EYE_REVIEW_BLIND_JUDGE', 'Eye review judge returned no visibleDetails naming rendered content; failing closed.');
	}
	if (opts.knownTexts.length > 0) {
		const joined = details.join(' ').toLowerCase();
		if (!opts.knownTexts.some((tok) => joined.includes(tok))) {
			failVision(
				'EYE_REVIEW_BLIND_JUDGE',
				`Eye review judge visibleDetails (${details.slice(0, 2).join(' | ')}) did not match any known visible page text; failing closed.`
			);
		}
	}
	const proof: JudgeImageProof = {
		model: opts.model,
		imageCount: opts.images.length,
		images: [...opts.images],
		visibleDetails: details
	};
	if (isRecord(opts.data)) {
		const review = isRecord(opts.data['part-review-result']) ? opts.data['part-review-result'] : opts.data;
		review.judgeImageProof = proof;
	}
	return proof;
}

export { extractJudgeImageProof, validateEyeReviewStepReceipt } from './factoryRunUiJudgeProof';
