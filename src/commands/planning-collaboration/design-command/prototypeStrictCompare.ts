import { perception } from '../../../../scripts/shared-checks/checkUnitPerception';
import { PNG } from 'pngjs';
import { ExpectedCliError } from '../../../core/errors';
import { sha256Hex, validateToleranceApproval } from './prototypeReferenceCropsSchema';
import type { CropComparisonResult, ToleranceApproval } from './prototypeReferenceCrops.types';

const MANUAL_APPROVERS = new Set(['daniel', 'danielfugere']);

function resolveLimits(
	cropId: string,
	referenceSha256: string,
	approval?: ToleranceApproval
): { maxChannelDiff: number; maxDiffPixelRatio: number; approvedBy?: string } {
	if (!approval) return { maxChannelDiff: 0, maxDiffPixelRatio: 0 };
	const checked = validateToleranceApproval(approval, cropId, referenceSha256);
	const approver = checked.approvedBy.trim().toLowerCase();
	if (!MANUAL_APPROVERS.has(approver)) {
		throw new ExpectedCliError('Visual tolerances require manual approval by Daniel.');
	}
	return {
		maxChannelDiff: checked.maxChannelDiff,
		maxDiffPixelRatio: checked.maxDiffPixelRatio,
		approvedBy: checked.approvedBy
	};
}

function measureDiffs(
	actual: Buffer,
	expected: Buffer,
	maxChannelDiff: number
): { diffPixels: number; worstChannelDiff: number } {
	let diffPixels = 0;
	let worstChannelDiff = 0;
	for (let i = 0; i < actual.length; i += 4) {
		const dr = Math.abs(actual[i] - expected[i]);
		const dg = Math.abs(actual[i + 1] - expected[i + 1]);
		const db = Math.abs(actual[i + 2] - expected[i + 2]);
		const da = Math.abs(actual[i + 3] - expected[i + 3]);
		const channelMax = Math.max(dr, dg, db, da);
		if (channelMax > worstChannelDiff) worstChannelDiff = channelMax;
		if (channelMax > maxChannelDiff) diffPixels += 1;
	}
	return { diffPixels, worstChannelDiff };
}

/**
 * Strictly compares an actual built screenshot against a reference crop PNG.
 * Zero tolerance by default; any non-zero tolerance requires Daniel's explicit manual approval.
 */
export function comparePngStrict(
	actualPng: Buffer,
	referencePng: Buffer,
	options: { cropId: string; toleranceApproval?: ToleranceApproval; designTarget?: number }
): CropComparisonResult {
	const referenceSha = sha256Hex(referencePng);
	const limits = resolveLimits(options.cropId, referenceSha, options.toleranceApproval);
	const actual = PNG.sync.read(actualPng);
	const expected = PNG.sync.read(referencePng);
	const totalPixels = expected.width * expected.height;
	const metrics = perception(expected, actual);
	const target = options.designTarget;
	if (target !== undefined && (!Number.isFinite(target) || target <= 0 || target > 100))
		throw new ExpectedCliError('Invalid design target');
	if (actual.width !== expected.width || actual.height !== expected.height) {
		return {
			...metrics,
			match: metrics.perceptualMatch,
			designTarget: target,
			passed: target !== undefined && metrics.perceptualMatch >= target,
			width: actual.width,
			height: actual.height,
			expectedWidth: expected.width,
			expectedHeight: expected.height,
			diffPixels: totalPixels,
			totalPixels,
			diffPixelRatio: 1,
			maxChannelDiff: 255,
			toleranceApplied: Boolean(options.toleranceApproval),
			approvedBy: limits.approvedBy,
			reason: `Dimensions differ: got ${actual.width}x${actual.height}, expected ${expected.width}x${expected.height}`
		};
	}
	const { diffPixels, worstChannelDiff } = measureDiffs(
		actual.data,
		expected.data,
		limits.maxChannelDiff
	);
	const diffPixelRatio = totalPixels > 0 ? diffPixels / totalPixels : 0;
	const withinLimits = diffPixelRatio <= limits.maxDiffPixelRatio;
	const match = withinLimits ? 100 : metrics.perceptualMatch;
	const passed = target === undefined ? withinLimits : match >= target;
	return {
		...metrics,
		match,
		designTarget: target,
		passed,
		width: actual.width,
		height: actual.height,
		expectedWidth: expected.width,
		expectedHeight: expected.height,
		diffPixels,
		totalPixels,
		diffPixelRatio,
		maxChannelDiff: worstChannelDiff,
		toleranceApplied: Boolean(options.toleranceApproval),
		...(limits.approvedBy ? { approvedBy: limits.approvedBy } : {}),
		...(!passed
			? {
					reason: `Pixel mismatch: ${diffPixels}/${totalPixels} pixels (${(diffPixelRatio * 100).toFixed(3)}%, max channel diff ${worstChannelDiff})`
				}
			: {})
	};
}
