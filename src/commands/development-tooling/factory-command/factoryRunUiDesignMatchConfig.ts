// @harness-uid u_kw7hf3onif
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { designTarget } from '../../planning-collaboration/design-command/prototypeDesignTarget';
import {
	partReferenceCropLinkSchema,
	toleranceApprovalSchema,
	verifyCropFile
} from '../../planning-collaboration/design-command/prototypeReferenceCropsSchema';
import type {
	PartReferenceCropLink,
	ReferenceCropsManifest,
	ToleranceApproval
} from '../../planning-collaboration/design-command/prototypeReferenceCrops.types';
import type { FactoryJsonRecord } from './factoryBuild.types';
import { compareDesignCrop } from './factoryRunUiDesignDiff';
import type {
	DesignMatchCropResult,
	DesignMatchDomTextItem,
	DesignMatchLoopConfig
} from './factoryRunUiDesignDiff.types';

export const DEFAULT_DESIGN_MATCH_TARGET = 90;
export const DEFAULT_DESIGN_MATCH_MAX_ROUNDS = 5;

export function resolveTrackerItem(bag: FactoryJsonRecord): string | undefined {
	const raw = bag.item ?? bag.trackerItem;
	return typeof raw === 'string' && raw.trim() ? raw.trim() : undefined;
}

export interface TargetWithCrops {
	part: string;
	target: string;
	targetPercent: number;
	referenceCrops: PartReferenceCropLink[];
}

function parseFinite(raw: unknown): number {
	if (typeof raw === 'number') return raw;
	if (typeof raw === 'string') return Number(raw);
	return NaN;
}

function clampNumber(raw: unknown, fallback: number, min: number, max: number): number {
	const num = parseFinite(raw);
	if (!Number.isFinite(num)) return fallback;
	return Math.max(min, Math.min(max, num));
}

function parsePerPartTargets(raw: unknown): Record<string, number> {
	if (!raw) return {};
	let source: unknown = raw;
	if (typeof raw === 'string') {
		try {
			source = JSON.parse(raw);
		} catch {
			return {};
		}
	}
	if (!source || typeof source !== 'object' || Array.isArray(source)) return {};
	const out: Record<string, number> = {};
	for (const [part, value] of Object.entries(source)) {
		const num = clampNumber(value, NaN, 1, 100);
		if (Number.isFinite(num)) out[part] = num;
	}
	return out;
}

function parseToleranceApprovals(raw: unknown): Map<string, ToleranceApproval> {
	const map = new Map<string, ToleranceApproval>();
	if (!Array.isArray(raw)) return map;
	for (const entry of raw) {
		const parsed = toleranceApprovalSchema.safeParse(entry);
		if (parsed.success) map.set(parsed.data.cropId, parsed.data);
	}
	return map;
}

export function resolveDesignMatchConfig(bag: FactoryJsonRecord): DesignMatchLoopConfig {
	const targetPercent = clampNumber(bag.designMatchTarget, DEFAULT_DESIGN_MATCH_TARGET, 1, 100);
	const maxRounds = Math.floor(
		clampNumber(bag.designMatchMaxRounds, DEFAULT_DESIGN_MATCH_MAX_ROUNDS, 1, 20)
	);
	const rawDir = bag.referenceCropsDir;
	return {
		targetPercent,
		maxRounds,
		perPartTargets: parsePerPartTargets(bag.designMatchTargets),
		toleranceApprovals: parseToleranceApprovals(bag.toleranceApprovals),
		referenceCropsDir: typeof rawDir === 'string' && rawDir.trim() ? rawDir.trim() : undefined
	};
}

export function resolveDesignMatchPlanDir(
	root: string,
	bag: FactoryJsonRecord,
	cfg: DesignMatchLoopConfig
): string | undefined {
	if (cfg.referenceCropsDir) return resolve(root, cfg.referenceCropsDir);
	if (typeof bag.planPath === 'string' && bag.planPath.trim()) {
		return dirname(resolve(root, bag.planPath));
	}
	const hubDefault = resolve(root, 'output/build-plans/prototypes/harness-hub');
	return existsSync(join(hubDefault, 'reference-crops.json')) ? hubDefault : undefined;
}

export function collectTargetsWithCrops(
	bag: FactoryJsonRecord,
	cfg: DesignMatchLoopConfig
): TargetWithCrops[] {
	const prepared = bag['prepared-targets'];
	if (!Array.isArray(prepared)) return [];
	const rows: TargetWithCrops[] = [];
	for (const entry of prepared) {
		const parsed = parseTargetRow(entry, cfg);
		if (parsed) rows.push(parsed);
	}
	return rows;
}

function parseTargetRow(entry: unknown, cfg: DesignMatchLoopConfig): TargetWithCrops | null {
	if (!entry || typeof entry !== 'object') return null;
	const rec = entry as Record<string, unknown>;
	if (!Array.isArray(rec.referenceCrops) || !rec.referenceCrops.length) return null;
	const crops = rec.referenceCrops
		.map((c) => partReferenceCropLinkSchema.safeParse(c))
		.filter((r) => r.success)
		.map((r) => r.data);
	if (!crops.length || typeof rec.part !== 'string' || typeof rec.target !== 'string') return null;
	const sharedDefault =
		cfg.perPartTargets[rec.part] ??
		(cfg.targetPercent !== DEFAULT_DESIGN_MATCH_TARGET
			? cfg.targetPercent
			: designTarget(rec.part));
	const targetPercent = clampNumber(rec.designMatchTarget, sharedDefault, 1, 100);
	return { part: rec.part, target: rec.target, targetPercent, referenceCrops: crops };
}

function hasOwnerApprovalReceipt(cropId: string, actualSha256: string, refSha256: string): boolean {
	const dir = join(homedir(), '.local/state/harness/test-units/reviews');
	const receipt = join(
		dir,
		`${cropId}-${refSha256.slice(0, 12)}-${actualSha256.slice(0, 12)}.receipt`
	);
	if (!existsSync(receipt)) return false;
	try {
		const parsed = JSON.parse(readFileSync(receipt, 'utf8')) as { action?: string; actor?: string };
		return parsed.action === 'approve' && Boolean(parsed.actor);
	} catch {
		return false;
	}
}

export function compareTargetCrops(params: {
	planDir: string;
	manifest: ReferenceCropsManifest;
	target: TargetWithCrops;
	shots: Map<string, { bytes: Buffer; domTexts?: DesignMatchDomTextItem[] }>;
	approvals: Map<string, ToleranceApproval>;
	diffDir: string;
}): DesignMatchCropResult[] {
	return params.target.referenceCrops.map((link) => {
		const entry = params.manifest.crops[link.id];
		if (entry?.sha256 !== link.sha256 || entry.file !== link.file) {
			throw Object.assign(new Error(`Plan reference crop mismatch: ${link.id}`), {
				code: 'PART_REVIEW_FAILED'
			});
		}
		const referencePng = verifyCropFile(params.planDir, entry);
		const captured = params.shots.get(link.id);
		if (!captured) {
			throw Object.assign(new Error(`Missing rendered screenshot for crop: ${link.id}`), {
				code: 'PART_REVIEW_FAILED'
			});
		}
		const actualSha = createHash('sha256').update(captured.bytes).digest('hex');
		return compareDesignCrop({
			link,
			referencePng,
			actualPng: captured.bytes,
			targetPercent: params.target.targetPercent,
			toleranceApproval: params.approvals.get(link.id),
			ownerReviewApproved: hasOwnerApprovalReceipt(link.id, actualSha, link.sha256),
			diffDir: params.diffDir,
			domTexts: captured.domTexts
		});
	});
}
