// @harness-uid u_kw7hf3onif
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { PNG } from 'pngjs';
import { perception } from '../../../../scripts/shared-checks/checkUnitPerception';
import { ExpectedCliError } from '../../../core/errors';
import {
	sha256Hex,
	validateToleranceApproval
} from '../../planning-collaboration/design-command/prototypeReferenceCropsSchema';
import type {
	PartReferenceCropLink,
	ToleranceApproval
} from '../../planning-collaboration/design-command/prototypeReferenceCrops.types';
import { summarizeDesignDifferences } from './factoryRunUiDesignDiffSummary';
import type { DesignMatchCropResult, DesignMatchDomTextItem } from './factoryRunUiDesignDiff.types';

const MANUAL_APPROVERS = new Set(['daniel', 'danielfugere']);
const DEFAULT_CHANNEL_TOLERANCE = 3;

function resolveTolerance(
	cropId: string,
	referenceSha256: string,
	approval?: ToleranceApproval
): { maxChannelDiff: number; maxDiffPixelRatio: number; approvedBy?: string } {
	if (!approval) {
		return { maxChannelDiff: DEFAULT_CHANNEL_TOLERANCE, maxDiffPixelRatio: 0 };
	}
	const checked = validateToleranceApproval(approval, cropId, referenceSha256);
	const approver = checked.approvedBy.trim().toLowerCase();
	if (!MANUAL_APPROVERS.has(approver)) {
		throw new ExpectedCliError('Visual tolerances require manual approval by Daniel.');
	}
	return {
		maxChannelDiff: Math.max(DEFAULT_CHANNEL_TOLERANCE, checked.maxChannelDiff),
		maxDiffPixelRatio: checked.maxDiffPixelRatio,
		approvedBy: checked.approvedBy
	};
}

function pixelMatches(a: PNG, b: PNG, pos: { x: number; y: number }, maxChannelDiff: number) {
	if (pos.x >= Math.min(a.width, b.width) || pos.y >= Math.min(a.height, b.height)) return false;
	const i = (pos.y * a.width + pos.x) * 4;
	const j = (pos.y * b.width + pos.x) * 4;
	for (let c = 0; c < 4; c++) {
		if (Math.abs((a.data[i + c] ?? 0) - (b.data[j + c] ?? 0)) > maxChannelDiff) return false;
	}
	return true;
}

function writeDiffPixel(
	diff: PNG,
	actPng: PNG,
	pos: { x: number; y: number },
	same: boolean
): void {
	const k = (pos.y * diff.width + pos.x) * 4;
	const inAct = pos.x < actPng.width && pos.y < actPng.height;
	const lum = inAct ? (actPng.data[(pos.y * actPng.width + pos.x) * 4] ?? 0) : 0;
	const grey = 18 + Math.round(lum * 0.29);
	diff.data[k] = same ? grey : 255;
	diff.data[k + 1] = same ? grey : 94;
	diff.data[k + 2] = same ? grey : 68;
	diff.data[k + 3] = 255;
}

function insideEither(refPng: PNG, actPng: PNG, x: number, y: number): boolean {
	return (x < refPng.width && y < refPng.height) || (x < actPng.width && y < actPng.height);
}

function computeDiffBitmap(refPng: PNG, actPng: PNG, maxChannelDiff: number) {
	const width = Math.max(refPng.width, actPng.width);
	const height = Math.max(refPng.height, actPng.height);
	const diff = new PNG({ width, height });
	let different = 0;
	let total = 0;
	for (let y = 0; y < height; y++) {
		for (let x = 0; x < width; x++) {
			if (!insideEither(refPng, actPng, x, y)) continue;
			total++;
			const pos = { x, y };
			const same = pixelMatches(refPng, actPng, pos, maxChannelDiff);
			if (!same) different++;
			writeDiffPixel(diff, actPng, pos, same);
		}
	}
	const matchPercent = total > 0 ? Number(((100 * (total - different)) / total).toFixed(2)) : 100;
	return {
		different,
		total,
		matchPercent,
		diffPng: different > 0 ? PNG.sync.write(diff) : undefined
	};
}

function isApprovedMatch(
	input: CompareDesignCropInput,
	dimsMatch: boolean,
	diffRatio: number,
	maxDiffPixelRatio: number
): boolean {
	if (input.ownerReviewApproved) return true;
	return Boolean(input.toleranceApproval) && dimsMatch && diffRatio <= maxDiffPixelRatio;
}

function saveDiffImage(diffDir: string | undefined, cropId: string, diffPng?: Buffer) {
	if (!diffDir || !diffPng) return undefined;
	mkdirSync(diffDir, { recursive: true });
	const outPath = join(diffDir, `${cropId}.diff.png`);
	writeFileSync(outPath, diffPng);
	return outPath;
}

export interface DesignMatchScore {
	different: number;
	total: number;
	matchPercent: number;
	exactMatchPercent?: number;
	offsetX?: number;
	offsetY?: number;
	backgroundShift?: number;
	diffPng?: Buffer;
}

export type DesignMatchScorer = (
	refPng: PNG,
	actPng: PNG,
	maxChannelDiff: number
) => DesignMatchScore;

function defaultDesignScorer(refPng: PNG, actPng: PNG, maxChannelDiff: number): DesignMatchScore {
	const bitmap = computeDiffBitmap(refPng, actPng, maxChannelDiff);
	const visual = perception(refPng, actPng);
	const clamped = Math.max(0, Math.min(100, Number(visual.perceptualMatch.toFixed(2))));
	return {
		...bitmap,
		matchPercent: clamped,
		exactMatchPercent: Number(visual.exactMatch.toFixed(2)),
		offsetX: visual.offsetX,
		offsetY: visual.offsetY,
		backgroundShift: visual.backgroundShift
	};
}

function visualMetrics(scored: DesignMatchScore) {
	return {
		...(scored.exactMatchPercent !== undefined
			? { exactMatchPercent: scored.exactMatchPercent }
			: {}),
		...(scored.offsetX !== undefined ? { offsetX: scored.offsetX } : {}),
		...(scored.offsetY !== undefined ? { offsetY: scored.offsetY } : {}),
		...(scored.backgroundShift !== undefined ? { backgroundShift: scored.backgroundShift } : {})
	};
}

export interface CompareDesignCropInput {
	link: PartReferenceCropLink;
	referencePng: Buffer;
	actualPng: Buffer;
	targetPercent: number;
	toleranceApproval?: ToleranceApproval;
	ownerReviewApproved?: boolean;
	diffDir?: string;
	domTexts?: DesignMatchDomTextItem[];
	scorer?: DesignMatchScorer;
}

/**
 * Compares a rendered part screenshot against its approved prototype crop, computing
 * match %, a highlighted diff PNG, and a short text summary of the biggest differences.
 * Daniel-approved tolerances and owner review approvals count as matches.
 */
export function compareDesignCrop(input: CompareDesignCropInput): DesignMatchCropResult {
	const refSha = sha256Hex(input.referencePng);
	const limits = resolveTolerance(input.link.id, refSha, input.toleranceApproval);
	const refPng = PNG.sync.read(input.referencePng);
	const actPng = PNG.sync.read(input.actualPng);
	const score = input.scorer ?? defaultDesignScorer;
	const scored = score(refPng, actPng, limits.maxChannelDiff);
	const { different, total, matchPercent, diffPng } = scored;
	const dimsMatch = refPng.width === actPng.width && refPng.height === actPng.height;
	const diffRatio = total > 0 ? different / total : 0;
	const toleranceApproved = isApprovedMatch(input, dimsMatch, diffRatio, limits.maxDiffPixelRatio);
	const effectiveMatch = toleranceApproved ? 100 : matchPercent;
	const { summary, differences } = summarizeDesignDifferences(
		refPng,
		actPng,
		effectiveMatch,
		input.domTexts
	);
	const diffPngPath = saveDiffImage(input.diffDir, input.link.id, diffPng);
	return {
		cropId: input.link.id,
		state: input.link.state,
		viewport: input.link.viewport,
		referenceFile: input.link.file,
		referenceSha256: input.link.sha256,
		matchPercent: effectiveMatch,
		...visualMetrics(scored),
		targetPercent: input.targetPercent,
		diffPixels: toleranceApproved ? 0 : different,
		totalPixels: total,
		passed: toleranceApproved || effectiveMatch >= input.targetPercent,
		toleranceApproved,
		...(limits.approvedBy ? { approvedBy: limits.approvedBy } : {}),
		width: actPng.width,
		height: actPng.height,
		expectedWidth: refPng.width,
		expectedHeight: refPng.height,
		...(diffPngPath ? { diffPngPath } : {}),
		...(diffPng ? { diffPngBase64: diffPng.toString('base64') } : {}),
		summary,
		differences
	};
}
