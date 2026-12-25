// @harness-uid u_kw7hf3onif
import { comparisonCss } from '../../planning-collaboration/design-command/prototypeComparisonMode';
import { dirname, resolve } from 'node:path';
import { z } from 'zod';
import {
	partReferenceCropLinkSchema,
	readAndVerifyReferenceCrops,
	toleranceApprovalSchema,
	verifyCropFile
} from '../../planning-collaboration/design-command/prototypeReferenceCropsSchema';
import { designTarget } from '../../planning-collaboration/design-command/prototypeDesignTarget';
import { comparePngStrict } from '../../planning-collaboration/design-command/prototypeStrictCompare';
import type {
	PartReferenceCropLink,
	ReferenceCropsManifest,
	ToleranceApproval
} from '../../planning-collaboration/design-command/prototypeReferenceCrops.types';
import type { ReferenceCropComparisonRecord } from './factoryRunUiReferenceCompare.types';

const renderedPngSchema = z.record(z.string(), z.string().min(1));

function fail(message: string): never {
	throw Object.assign(new Error(message), { code: 'PART_REVIEW_FAILED' });
}

function resolvePlanDir(root: string, request: Record<string, unknown>): string | undefined {
	if (typeof request.referenceCropsDir === 'string' && request.referenceCropsDir.trim()) {
		return resolve(root, request.referenceCropsDir);
	}
	if (typeof request.planPath === 'string' && request.planPath.trim()) {
		return dirname(resolve(root, request.planPath));
	}
	return undefined;
}

function parseApprovals(raw: unknown): Map<string, ToleranceApproval> {
	const map = new Map<string, ToleranceApproval>();
	if (!Array.isArray(raw)) return map;
	for (const entry of raw) {
		const parsed = toleranceApprovalSchema.parse(entry);
		map.set(parsed.cropId, parsed);
	}
	return map;
}

function verifySingleCrop(
	ctx: {
		planDir: string;
		manifest: ReferenceCropsManifest;
		approvals: Map<string, ToleranceApproval>;
		capturedByCropId: Map<string, Buffer>;
	},
	link: PartReferenceCropLink
): ReferenceCropComparisonRecord {
	const entry = ctx.manifest.crops[link.id];
	if (entry?.sha256 !== link.sha256 || entry.file !== link.file) {
		fail('Plan reference crop does not match approved manifest: ' + link.id);
	}
	const referencePng = verifyCropFile(ctx.planDir, entry);
	const actualPng = ctx.capturedByCropId.get(link.id);
	if (!actualPng) fail('Missing rendered screenshot for reference crop: ' + link.id);
	const result = comparePngStrict(actualPng, referencePng, {
		cropId: link.id,
		designTarget: designTarget(entry.part),
		toleranceApproval: ctx.approvals.get(link.id)
	});
	if (!result.passed) {
		fail(`Reference crop mismatch for ${link.id}: ${result.reason ?? 'pixels differ'}`);
	}
	return {
		cropId: link.id,
		state: link.state,
		viewport: link.viewport,
		referenceFile: link.file,
		referenceSha256: link.sha256,
		result
	};
}

/**
 * Verifies captured part screenshots strictly against the approved plan's reference crops.
 * Fails closed on missing/unapproved references or pixel differences without Daniel's manual approval.
 */
export function verifyReferenceCrops(
	root: string,
	request: Record<string, unknown>,
	referenceCrops: PartReferenceCropLink[] | undefined,
	capturedByCropId: Map<string, Buffer>
): ReferenceCropComparisonRecord[] | undefined {
	if (!referenceCrops?.length) return undefined;
	const planDir = resolvePlanDir(root, request);
	if (!planDir) fail('Missing plan directory for reference crop verification');
	const manifest = readAndVerifyReferenceCrops(planDir, { requireApproved: true });
	const approvals = parseApprovals(request.toleranceApprovals);
	return referenceCrops.map((link) =>
		verifySingleCrop({ planDir, manifest, approvals, capturedByCropId }, link)
	);
}

/**
 * Extracts captured PNG buffers keyed by crop ID from TestFactory / part-tester inputs.
 */
export function collectCapturedCropPngs(
	shots: Array<{ width: number; height: number; bytes: Buffer }>,
	referenceCrops: PartReferenceCropLink[] | undefined,
	explicitBase64?: unknown
): Map<string, Buffer> {
	const map = new Map<string, Buffer>();
	if (explicitBase64 !== undefined) {
		const parsed = renderedPngSchema.parse(explicitBase64);
		for (const [id, b64] of Object.entries(parsed)) {
			map.set(id, Buffer.from(b64, 'base64'));
		}
		return map;
	}
	for (const crop of referenceCrops ?? []) {
		const expectedWidth = { phone: 390, tablet: 834, desktop: 1440 }[crop.viewport];
		const matched = shots.find((s) => s.width === expectedWidth);
		if (matched) map.set(crop.id, matched.bytes);
	}
	return map;
}

/**
 * Runs optional reference crop verification for a rendered UI part-tester target.
 */
export function verifyPartTesterReferenceCrops(
	root: string,
	request: Record<string, unknown>,
	shots: Array<{ width: number; height: number; bytes: Buffer }>,
	referenceCrops: PartReferenceCropLink[] | undefined
): { referenceComparisons?: ReferenceCropComparisonRecord[] } {
	if (!referenceCrops?.length) return {};
	const captured = collectCapturedCropPngs(shots, referenceCrops, request.renderedCropPngs);
	const referenceComparisons = verifyReferenceCrops(root, request, referenceCrops, captured);
	return referenceComparisons ? { referenceComparisons } : {};
}

export function partDocumentHtml(
	imports: string,
	styles: { css: string; theme: string; shared: boolean; slot?: string } | undefined
): string {
	const csp =
		"default-src 'none'; script-src 'self' 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'";
	const security =
		'<meta http-equiv="Content-Security-Policy" content="' +
		csp +
		'"><link rel="icon" href="data:,">';
	const runtime = '<script type="importmap">' + imports + '</script>';
	const mount = '<script type="module" src="/mount.js"></script>';
	if (!styles)
		return (
			'<!doctype html>' +
			security +
			'<style>' +
			comparisonCss +
			'</style>' +
			runtime +
			'<body>' +
			mount
		);
	const scope = styles.shared ? ' class="home-scheme"' : '';
	const page = styles.shared ? ' class="home-page hh-home"' : '';
	return `<!doctype html><html lang="en" data-theme="${styles.theme}"${scope}><head><meta charset="utf-8">${security}<style data-hub-theme>${styles.css}
${comparisonCss}</style>${runtime}</head><body${page}${styles.slot ? ' data-hub-page' : ''}>${styles.slot ?? ''}${mount}</body></html>`;
}

export function buildPartReviewReceipt(
	proof: Record<string, unknown>,
	screenshots: unknown,
	comparisons: unknown,
	refs: { referenceComparisons?: ReferenceCropComparisonRecord[] }
) {
	return {
		ok: true,
		passed: true,
		...proof,
		screenshots,
		...(comparisons ? { comparisons } : {}),
		...refs
	};
}

export const PART_TESTER_PINS = [
	'item',
	'planCommit',
	'planPath',
	'planSha256',
	'visualFixture',
	'uiTheme',
	'referenceCropsDir',
	'toleranceApprovals',
	'designMatchTarget',
	'designMatchMaxRounds',
	'designMatchTargets'
] as const;

/**
 * Checks optional reference crop assertions attached to TestFactory module inputs.
 */
export function verifyTestFactoryReferenceCrops(
	root: string,
	inputs: Record<string, unknown>
): ReferenceCropComparisonRecord[] | undefined {
	const rawCrops = inputs.referenceCrops;
	if (!Array.isArray(rawCrops) || !rawCrops.length) return undefined;
	const crops = z.array(partReferenceCropLinkSchema).parse(rawCrops);
	const captured = collectCapturedCropPngs([], crops, inputs.renderedCropPngs);
	return verifyReferenceCrops(root, inputs, crops, captured);
}
