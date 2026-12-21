// @harness-uid u_kw7hf3onif
import {
	readAndVerifyReferenceCrops,
	verifyCropFile
} from '../../planning-collaboration/design-command/prototypeReferenceCropsSchema';
import type {
	PartReferenceCropLink,
	ReferenceCropsManifest,
	ToleranceApproval
} from '../../planning-collaboration/design-command/prototypeReferenceCrops.types';
import type {
	DesignMatchComparisonRecord,
	DesignMatchSummary
} from './factoryRunUiReferenceCompare.types';
import { designTarget as partDesignTarget } from '../../planning-collaboration/design-command/prototypeDesignTarget';
import {
	collectCapturedCropPngs,
	compareCropPercent,
	parseApprovals,
	resolveDesignTarget,
	resolvePlanDir
} from './factoryRunUiDesignMatch';

function fail(message: string): never {
	throw Object.assign(new Error(message), { code: 'PART_REVIEW_FAILED' });
}

function compareSingleCropPercent(
	ctx: {
		planDir: string;
		manifest: ReferenceCropsManifest;
		approvals: Map<string, ToleranceApproval>;
		capturedByCropId: Map<string, Buffer>;
		overrideTarget?: number;
	},
	link: PartReferenceCropLink
): DesignMatchComparisonRecord {
	const entry = ctx.manifest.crops[link.id];
	if (entry?.sha256 !== link.sha256 || entry.file !== link.file) {
		fail('Plan reference crop does not match approved manifest: ' + link.id);
	}
	const referencePng = verifyCropFile(ctx.planDir, entry);
	const actualPng = ctx.capturedByCropId.get(link.id);
	if (!actualPng) fail('Missing rendered screenshot for reference crop: ' + link.id);
	const designTarget = ctx.overrideTarget ?? partDesignTarget(entry.part);
	const compared = compareCropPercent(actualPng, referencePng, {
		cropId: link.id,
		designTarget,
		toleranceApproval: ctx.approvals.get(link.id)
	});
	return {
		cropId: link.id,
		state: link.state,
		viewport: link.viewport,
		referenceFile: link.file,
		referenceSha256: link.sha256,
		targetPercent: designTarget,
		matchPercent: compared.matchPercent,
		exactMatch: compared.exactMatch,
		...(compared.perceptualMatchPercent !== undefined
			? { perceptualMatchPercent: compared.perceptualMatchPercent }
			: {}),
		...(compared.offsetX !== undefined ? { offsetX: compared.offsetX } : {}),
		...(compared.offsetY !== undefined ? { offsetY: compared.offsetY } : {}),
		passed: compared.passed,
		...(compared.reason ? { reason: compared.reason } : {}),
		result: compared.result
	};
}

/**
 * Percent-mode part-tester comparison: records + summary, no throw below
 * target; missing screenshots and unapproved manifests still fail closed.
 */
export function comparePartTesterReferenceCrops(
	root: string,
	request: Record<string, unknown>,
	shots: Array<{ width: number; height: number; bytes: Buffer }>,
	referenceCrops: PartReferenceCropLink[] | undefined
): { referenceComparisons: DesignMatchComparisonRecord[]; designMatch: DesignMatchSummary } {
	if (!referenceCrops?.length) fail('Missing reference crops for design match comparison');
	const planDir = resolvePlanDir(root, request);
	if (!planDir) fail('Missing plan directory for reference crop verification');
	const overrideTarget =
		request.designTargetOverride === undefined
			? undefined
			: resolveDesignTarget(request.designTargetOverride);
	const manifest = readAndVerifyReferenceCrops(planDir, { requireApproved: true });
	const captured = collectCapturedCropPngs(shots, referenceCrops, request.renderedCropPngs);
	const comparisons = referenceCrops.map((link) =>
		compareSingleCropPercent(
			{
				planDir,
				manifest,
				approvals: parseApprovals(request.toleranceApprovals),
				capturedByCropId: captured,
				overrideTarget
			},
			link
		)
	);
	const minMatchPercent = Math.min(...comparisons.map((c) => c.matchPercent));
	return {
		referenceComparisons: comparisons,
		designMatch: {
			targetPercent: overrideTarget ?? comparisons[0]?.targetPercent ?? 90,
			passed: comparisons.every((c) => c.passed),
			minMatchPercent,
			comparisons
		}
	};
}
