// @harness-uid u_kw7hf3onif
import { dirname, resolve } from 'node:path';
import { z } from 'zod';
import { ExpectedCliError } from '../../../core/errors';
import { toleranceApprovalSchema } from '../../planning-collaboration/design-command/prototypeReferenceCropsSchema';
import { comparePngStrict } from '../../planning-collaboration/design-command/prototypeStrictCompare';
import type {
	PartReferenceCropLink,
	ToleranceApproval
} from '../../planning-collaboration/design-command/prototypeReferenceCrops.types';
import type {
	CropPercentComparison,
	NormalizedCropMatch
} from './factoryRunUiReferenceCompare.types';

export const DEFAULT_DESIGN_TARGET = 90;
export const DEFAULT_DESIGN_MAX_ROUNDS = 3;

const renderedPngSchema = z.record(z.string(), z.string().min(1));

function numeric(value: unknown): number | undefined {
	return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}

function percentValue(value: unknown): number | undefined {
	const raw = numeric(value);
	if (raw === undefined) return undefined;
	return Math.min(100, Math.max(0, raw));
}

/** Resolve a design-match target percent; Daniel's default is 90 when unset. */
export function resolveDesignTarget(value: unknown, fallback = DEFAULT_DESIGN_TARGET): number {
	if (value === undefined || value === null || value === '') return fallback;
	const target = typeof value === 'string' ? Number(value) : value;
	if (typeof target !== 'number' || !Number.isFinite(target) || target <= 0 || target > 100)
		throw new ExpectedCliError(
			`Invalid design target (--design-target): ${String(value)}; expected a percent in (0, 100].`
		);
	return target;
}

/** Resolve the maximum design-match rounds; default 3 when unset. */
export function resolveDesignMaxRounds(
	value: unknown,
	fallback = DEFAULT_DESIGN_MAX_ROUNDS
): number {
	if (value === undefined || value === null || value === '') return fallback;
	const rounds = typeof value === 'string' ? Number(value) : value;
	if (typeof rounds !== 'number' || !Number.isInteger(rounds) || rounds <= 0)
		throw new ExpectedCliError(
			`Invalid design max rounds (--design-max-rounds): ${String(value)}; expected a positive integer.`
		);
	return rounds;
}

/**
 * Normalize a comparator result into a percent match, reading the shared
 * comparator's percent fields (match, perceptualMatch, exactMatch as a
 * percent) and otherwise deriving the percent from the strict diff ratio.
 */
function matchPercentOf(record: Record<string, unknown>): number | undefined {
	const match = percentValue(record.match);
	if (match !== undefined) return match;
	const ratio = numeric(record.diffPixelRatio);
	if (ratio !== undefined) return Math.min(100, Math.max(0, (1 - ratio) * 100));
	return record.passed === true ? 100 : undefined;
}

function exactMatchOf(record: Record<string, unknown>, matchPercent: number | undefined): boolean {
	if (typeof record.exactMatch === 'boolean') return record.exactMatch;
	const exactPercent = numeric(record.exactMatch);
	if (exactPercent !== undefined) return exactPercent >= 100;
	if (numeric(record.diffPixels) !== undefined) return record.diffPixels === 0;
	return matchPercent === 100;
}

function asRecord(value: unknown): Record<string, unknown> {
	return value && typeof value === 'object' && !Array.isArray(value)
		? (value as Record<string, unknown>)
		: {};
}

function optionalMatchFields(record: Record<string, unknown>) {
	const perceptualMatchPercent = percentValue(record.perceptualMatch);
	const offsetX = numeric(record.offsetX);
	const offsetY = numeric(record.offsetY);
	return {
		...(perceptualMatchPercent !== undefined ? { perceptualMatchPercent } : {}),
		...(offsetX !== undefined ? { offsetX } : {}),
		...(offsetY !== undefined ? { offsetY } : {}),
		...(typeof record.reason === 'string' && record.reason ? { reason: record.reason } : {})
	};
}

export function normalizeCropMatch(result: unknown, designTarget: number): NormalizedCropMatch {
	const record = asRecord(result);
	const matchPercent = matchPercentOf(record);
	return {
		matchPercent: matchPercent ?? 0,
		exactMatch: exactMatchOf(record, matchPercent),
		...optionalMatchFields(record),
		passed: matchPercent !== undefined && matchPercent >= designTarget
	};
}

/** Compare one built screenshot with its reference crop and normalize the match %. */
export function compareCropPercent(
	actualPng: Buffer,
	referencePng: Buffer,
	options: { cropId: string; designTarget: number; toleranceApproval?: ToleranceApproval }
): CropPercentComparison {
	const { cropId, designTarget, toleranceApproval } = options;
	const strictOptions: {
		cropId: string;
		designTarget: number;
		toleranceApproval?: ToleranceApproval;
	} = { cropId, designTarget, ...(toleranceApproval ? { toleranceApproval } : {}) };
	const result = comparePngStrict(actualPng, referencePng, strictOptions);
	return { ...normalizeCropMatch(result, designTarget), result };
}

export function resolvePlanDir(root: string, request: Record<string, unknown>): string | undefined {
	if (typeof request.referenceCropsDir === 'string' && request.referenceCropsDir.trim()) {
		return resolve(root, request.referenceCropsDir);
	}
	if (typeof request.planPath === 'string' && request.planPath.trim()) {
		return dirname(resolve(root, request.planPath));
	}
	return undefined;
}

export function parseApprovals(raw: unknown): Map<string, ToleranceApproval> {
	const map = new Map<string, ToleranceApproval>();
	if (!Array.isArray(raw)) return map;
	for (const entry of raw) {
		const parsed = toleranceApprovalSchema.parse(entry);
		map.set(parsed.cropId, parsed);
	}
	return map;
}

/** Extract captured PNG buffers keyed by crop ID from part-tester shots or explicit base64. */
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
		const expectedWidth = crop.viewport === 'phone' ? 390 : 1440;
		const matched = shots.find((s) => s.width === expectedWidth);
		if (matched) map.set(crop.id, matched.bytes);
	}
	return map;
}
