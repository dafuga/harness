import { createHash } from 'node:crypto';
import { lstatSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { z } from 'zod';
import { ExpectedCliError } from '../../../core/errors';
import type {
	PartReferenceCropLink,
	ReferenceCropEntry,
	ReferenceCropsManifest,
	ToleranceApproval
} from './prototypeReferenceCrops.types';

const hex64 = z.string().regex(/^[a-f0-9]{64}$/);
const safeRel = z
	.string()
	.min(1)
	.regex(/^(?!\/)(?!.*\.\.)(?:[\w.-]+\/)*[\w.-]+\.png$/);

export const cropBoundsSchema = z.strictObject({
	x: z.number().min(0),
	y: z.number().min(0),
	width: z.number().positive(),
	height: z.number().positive(),
	selector: z.string().min(1),
	method: z.enum(['data-part', 'data-m', 'bbox', 'viewport'])
});

export const referenceCropEntrySchema = z.strictObject({
	id: z.string().min(1),
	kind: z.enum(['page', 'component']),
	part: z.string().min(1),
	page: z.string().min(1),
	state: z.string().min(1),
	viewport: z.enum(['phone', 'desktop']),
	file: safeRel,
	sha256: hex64,
	bytes: z.number().int().positive(),
	width: z.number().int().positive(),
	height: z.number().int().positive(),
	crop: cropBoundsSchema
});

export const partReferenceCropLinkSchema = z.strictObject({
	id: z.string().min(1),
	state: z.string().min(1),
	viewport: z.enum(['phone', 'desktop']),
	file: safeRel,
	sha256: hex64,
	width: z.number().int().positive(),
	height: z.number().int().positive(),
	crop: cropBoundsSchema
});

export const missingCropSchema = z.strictObject({
	id: z.string().min(1),
	kind: z.enum(['page', 'component']),
	part: z.string().min(1),
	state: z.string().min(1),
	viewport: z.enum(['phone', 'desktop']),
	reason: z.string().min(1)
});

export const approvalProofSchema = z.strictObject({
	status: z.enum(['approved', 'unapproved']),
	approvedBy: z.string().min(1).optional(),
	approvedAt: z.string().min(1).optional(),
	trackerItem: z.string().min(1).optional(),
	proofSha256: hex64.optional()
});

export const referenceCropsManifestSchema = z.strictObject({
	schemaVersion: z.literal(1),
	generatedAt: z.string().min(1),
	prototype: z.strictObject({
		artifact: z.string().min(1),
		version: z.string().min(1),
		sha256: hex64,
		sourcePath: z.string().min(1).optional(),
		markerContract: z.enum(['data-part', 'data-part-or-data-m'])
	}),
	approval: approvalProofSchema,
	mockFixture: z.strictObject({
		source: z.string().min(1),
		sha256: hex64,
		fixedTime: z.string().min(1),
		timezoneId: z.string().min(1),
		locale: z.string().min(1),
		theme: z.enum(['dark', 'light']),
		designOnlyHidden: z.boolean().optional()
	}),
	viewports: z.strictObject({
		phone: z.strictObject({
			width: z.literal(390),
			height: z.literal(844),
			deviceScaleFactor: z.literal(1)
		}),
		desktop: z.strictObject({
			width: z.literal(1440),
			height: z.literal(900),
			deviceScaleFactor: z.literal(1)
		})
	}),
	crops: z.record(z.string(), referenceCropEntrySchema),
	missing: z.array(missingCropSchema).optional(),
	manifestSha256: hex64
});

export const toleranceApprovalSchema = z.strictObject({
	cropId: z.string().min(1),
	cropSha256: hex64,
	approvedBy: z.string().min(1),
	approvedAt: z.string().min(1),
	approvalItem: z.string().min(1),
	reason: z.string().min(1),
	maxChannelDiff: z.number().int().min(0).max(255),
	maxDiffPixelRatio: z.number().min(0).max(1)
});

export function sha256Hex(data: Buffer | string): string {
	return createHash('sha256').update(data).digest('hex');
}

export function computeManifestSha256(
	manifest: Omit<ReferenceCropsManifest, 'manifestSha256'>
): string {
	const canonical = {
		schemaVersion: manifest.schemaVersion,
		prototype: manifest.prototype,
		approval: manifest.approval,
		mockFixture: manifest.mockFixture,
		viewports: manifest.viewports,
		crops: Object.fromEntries(
			Object.keys(manifest.crops)
				.sort()
				.map((k) => [k, manifest.crops[k]])
		),
		missing: manifest.missing ?? []
	};
	return sha256Hex(JSON.stringify(canonical));
}

export function pngHeaderDimensions(bytes: Buffer): { width: number; height: number } {
	const magic = '89504e470d0a1a0a0000000d49484452';
	if (bytes.length < 24 || bytes.subarray(0, 16).toString('hex') !== magic) {
		throw new ExpectedCliError('Invalid PNG header for reference crop.');
	}
	return { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) };
}

function readRegularFile(filePath: string): Buffer {
	const stats = lstatSync(filePath, { throwIfNoEntry: false });
	if (!stats?.isFile()) {
		throw new ExpectedCliError('Missing or non-regular reference crop file: ' + filePath);
	}
	return readFileSync(filePath);
}

export function verifyCropFile(planDir: string, entry: ReferenceCropEntry): Buffer {
	const filePath = resolve(planDir, entry.file);
	const bytes = readRegularFile(filePath);
	if (bytes.length !== entry.bytes || sha256Hex(bytes) !== entry.sha256) {
		throw new ExpectedCliError('Reference crop SHA256 mismatch for ' + entry.id);
	}
	const dims = pngHeaderDimensions(bytes);
	if (dims.width !== entry.width || dims.height !== entry.height) {
		throw new ExpectedCliError('Reference crop dimensions mismatch for ' + entry.id);
	}
	return bytes;
}

export function readAndVerifyReferenceCrops(
	planDir: string,
	options: { requireApproved?: boolean; verifyFiles?: boolean } = {}
): ReferenceCropsManifest {
	const raw = readRegularFile(join(planDir, 'reference-crops.json')).toString('utf8');
	const parsed = referenceCropsManifestSchema.parse(JSON.parse(raw));
	const { manifestSha256, ...body } = parsed;
	if (computeManifestSha256(body) !== manifestSha256) {
		throw new ExpectedCliError('Reference crops manifest hash mismatch.');
	}
	if (options.requireApproved !== false && !parsed.mockFixture.designOnlyHidden)
		throw new Error('Regenerate prototype references with design-only controls hidden');
	if (options.requireApproved !== false && parsed.approval.status !== 'approved') {
		throw new ExpectedCliError('Reference crops require an approved prototype.');
	}
	if (options.verifyFiles) {
		for (const entry of Object.values(parsed.crops)) verifyCropFile(planDir, entry);
	}
	return parsed;
}

export function resolvePartReferenceCrops(
	manifest: ReferenceCropsManifest,
	partName: string
): PartReferenceCropLink[] {
	return Object.values(manifest.crops)
		.filter((entry) => entry.part === partName)
		.sort((a, b) => a.id.localeCompare(b.id))
		.map(({ id, state, viewport, file, sha256, width, height, crop }) => ({
			id,
			state,
			viewport,
			file,
			sha256,
			width,
			height,
			crop
		}));
}

export function validateToleranceApproval(
	approval: ToleranceApproval,
	cropId: string,
	cropSha256: string
): ToleranceApproval {
	const parsed = toleranceApprovalSchema.parse(approval);
	if (parsed.cropId !== cropId || parsed.cropSha256 !== cropSha256) {
		throw new ExpectedCliError('Tolerance approval does not match crop identity or hash.');
	}
	return parsed;
}
