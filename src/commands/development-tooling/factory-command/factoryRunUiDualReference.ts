// @harness-uid u_kw7hf3onif
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { z } from 'zod';
import { sha256Hex } from '../../planning-collaboration/design-command/prototypeReferenceCropsSchema';
import type {
	PartReferenceCropLink,
	ToleranceApproval
} from '../../planning-collaboration/design-command/prototypeReferenceCrops.types';
import { compareDesignCrop, type DesignMatchScorer } from './factoryRunUiDesignDiff';
import type { DesignMatchCropResult, DesignMatchDomTextItem } from './factoryRunUiDesignDiff.types';

const SAFE_ID_RE = /^[\w.-]{1,160}$/;

const buildRefEntrySchema = z.object({
	cropId: z.string().min(1),
	file: z.string().min(1),
	sha256: z.string().regex(/^[0-9a-f]{64}$/),
	approvedBy: z.string().min(1),
	approvedAt: z.string().min(1),
	prototypeSha256: z.string().regex(/^[0-9a-f]{64}$/),
	designMatchPercent: z.number().min(0).max(100)
});

const buildRefManifestSchema = z.object({
	schemaVersion: z.literal(1),
	references: z.record(z.string(), buildRefEntrySchema)
});

export type BuildReferenceEntry = z.infer<typeof buildRefEntrySchema>;

export interface DualReferenceComparison {
	cropId: string;
	actualSha256: string;
	/** Comparison 1: approved prototype crop (design target, gates build loop). */
	prototypeComparison: DesignMatchCropResult;
	/** Comparison 2: approved build screenshot (strict regression baseline checked on every PR). */
	buildReference: {
		status: 'matched' | 'regressed' | 'unapproved-initial';
		referenceSha256: string | null;
		approvedBy?: string;
		approvedAt?: string;
		regressionPassed: boolean;
		reason?: string;
	};
}

export function resolveBuildReferenceDir(root: string, explicitDir?: string): string {
	if (explicitDir) return explicitDir;
	const repoDir = join(root, 'output', 'build-references');
	if (existsSync(join(repoDir, 'manifest.json'))) return repoDir;
	return join(homedir(), '.local', 'state', 'harness', 'test-units', 'build-references');
}

function readManifest(dir: string): {
	schemaVersion: 1;
	references: Record<string, BuildReferenceEntry>;
} {
	const manifestPath = join(dir, 'manifest.json');
	if (!existsSync(manifestPath)) return { schemaVersion: 1, references: {} };
	const parsed = buildRefManifestSchema.safeParse(JSON.parse(readFileSync(manifestPath, 'utf8')));
	return parsed.success ? parsed.data : { schemaVersion: 1, references: {} };
}

/** Reads the verified approved build reference PNG and metadata for one part/state/size, if recorded. */
export function readBuildReference(
	root: string,
	cropId: string,
	explicitDir?: string
): { entry: BuildReferenceEntry; png: Buffer } | null {
	if (!SAFE_ID_RE.test(cropId)) return null;
	const dir = resolveBuildReferenceDir(root, explicitDir);
	const manifest = readManifest(dir);
	const entry = manifest.references[cropId];
	if (!entry) return null;
	const pngPath = join(dir, entry.file);
	if (!existsSync(pngPath)) return null;
	const png = readFileSync(pngPath);
	if (sha256Hex(png) !== entry.sha256) {
		throw Object.assign(new Error(`Build reference integrity failure for ${cropId}`), {
			code: 'PART_REVIEW_FAILED'
		});
	}
	return { entry, png };
}

/**
 * Approves a built screenshot as the new strict BUILD REFERENCE (e.g. from Compare),
 * updating the stored build reference and immediately recomputing design match % against
 * the approved PROTOTYPE crop.
 */
export function approveBuildReference(input: {
	root: string;
	link: PartReferenceCropLink;
	actualPng: Buffer;
	prototypePng: Buffer;
	approvedBy: string;
	targetPercent: number;
	toleranceApproval?: ToleranceApproval;
	buildRefDir?: string;
	scorer?: DesignMatchScorer;
}): { entry: BuildReferenceEntry; designMatch: DesignMatchCropResult } {
	const { root, link, actualPng, prototypePng, approvedBy } = input;
	if (!SAFE_ID_RE.test(link.id)) throw new Error('Invalid crop ID for build reference');
	const dir = input.buildRefDir ?? join(root, 'output', 'build-references');
	mkdirSync(dir, { recursive: true });
	const designMatch = compareDesignCrop({
		link,
		referencePng: prototypePng,
		actualPng,
		targetPercent: input.targetPercent,
		toleranceApproval: input.toleranceApproval,
		scorer: input.scorer
	});
	const file = `${link.id}.png`;
	writeFileSync(join(dir, file), actualPng);
	const manifest = readManifest(dir);
	const entry: BuildReferenceEntry = {
		cropId: link.id,
		file,
		sha256: sha256Hex(actualPng),
		approvedBy,
		approvedAt: new Date().toISOString(),
		prototypeSha256: sha256Hex(prototypePng),
		designMatchPercent: designMatch.matchPercent
	};
	manifest.references[link.id] = entry;
	writeFileSync(join(dir, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
	return { entry, designMatch };
}

function evaluateBuildRef(
	stored: ReturnType<typeof readBuildReference>,
	actualPng: Buffer,
	ownerReviewApproved?: boolean
): DualReferenceComparison['buildReference'] {
	if (!stored) {
		return {
			status: 'unapproved-initial',
			referenceSha256: null,
			regressionPassed: false,
			reason: 'No approved build reference recorded yet; approve in Compare.'
		};
	}
	const exactMatch = actualPng.equals(stored.png) || Boolean(ownerReviewApproved);
	return {
		status: exactMatch ? 'matched' : 'regressed',
		referenceSha256: stored.entry.sha256,
		approvedBy: stored.entry.approvedBy,
		approvedAt: stored.entry.approvedAt,
		regressionPassed: exactMatch,
		...(!exactMatch
			? { reason: `Unapproved change from build reference (${stored.entry.sha256.slice(0, 12)})` }
			: {})
	};
}

/**
 * Same capture, two comparisons:
 * (1) PROTOTYPE crop -> design match % (with Daniel-approved tolerances)
 * (2) BUILD REFERENCE -> strict PR regression baseline (any unapproved pixel change fails).
 */
export function compareDualReferences(input: {
	root: string;
	link: PartReferenceCropLink;
	prototypePng: Buffer;
	actualPng: Buffer;
	targetPercent: number;
	toleranceApproval?: ToleranceApproval;
	ownerReviewApproved?: boolean;
	diffDir?: string;
	buildRefDir?: string;
	domTexts?: DesignMatchDomTextItem[];
	scorer?: DesignMatchScorer;
}): DualReferenceComparison {
	const prototypeComparison = compareDesignCrop({
		link: input.link,
		referencePng: input.prototypePng,
		actualPng: input.actualPng,
		targetPercent: input.targetPercent,
		toleranceApproval: input.toleranceApproval,
		ownerReviewApproved: input.ownerReviewApproved,
		diffDir: input.diffDir,
		domTexts: input.domTexts,
		scorer: input.scorer
	});
	const stored = readBuildReference(input.root, input.link.id, input.buildRefDir);
	return {
		cropId: input.link.id,
		actualSha256: sha256Hex(input.actualPng),
		prototypeComparison,
		buildReference: evaluateBuildRef(stored, input.actualPng, input.ownerReviewApproved)
	};
}
