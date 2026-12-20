// @harness-uid u_kw7hf3onif
import { existsSync, lstatSync, readFileSync } from 'node:fs';
import { resolve, sep } from 'node:path';
import { z } from 'zod';
import type { FactoryJsonRecord } from './factoryBuild.types';
import {
	buildBenchmarkModuleInputSchema,
	buildCallTimingSchema,
	buildTargetMetricsSchema,
	COMMIT_SHA_RE,
	safeIdSchema,
	safePageIdSchema,
	safeRelativePathSchema
} from './buildBenchmarkSchema';
import type { BenchmarkManifestModule } from './buildBenchmark.types';

export const benchmarkManifestModuleSchema = z.strictObject({
	targetId: safeIdSchema,
	sourcePath: safeRelativePathSchema.optional()
});

export const benchmarkMeasurementRequestV1Schema = z.strictObject({
	version: z.literal(1),
	kind: z.enum(['page', 'component', 'feature']),
	pageId: safePageIdSchema,
	commit: z.string().regex(COMMIT_SHA_RE),
	device: z.enum(['desktop', 'tablet', 'mobile', 'build']),
	isolated: z.literal(true),
	modules: z.array(benchmarkManifestModuleSchema),
	suite: safeIdSchema.optional()
});

export const benchmarkTelemetryV1Schema = z.strictObject({
	version: z.literal(1),
	runId: safeIdSchema.optional(),
	commit: z.string().regex(COMMIT_SHA_RE),
	pageId: safePageIdSchema,
	device: z.enum(['desktop', 'tablet', 'mobile', 'build']).optional(),
	recordedAt: z.string().datetime({ offset: true }).optional(),
	isolated: z.literal(true),
	pageMetrics: buildTargetMetricsSchema.partial().optional(),
	modules: z.array(buildBenchmarkModuleInputSchema),
	calls: z.array(buildCallTimingSchema).optional()
});

const optText = (v: unknown): string | undefined =>
	typeof v === 'string' && v.trim() ? v.trim() : undefined;
function badRequest(message: string): never {
	throw Object.assign(new Error(message), { code: 'INVALID_BUILD_REQUEST' });
}

export function readJsonNoSymlink(filePath: string, label: string): unknown {
	if (!existsSync(filePath)) badRequest(`${label} not found`);
	if (lstatSync(filePath).isSymbolicLink()) badRequest(`Refusing symlinked ${label}`);
	try {
		return JSON.parse(readFileSync(filePath, 'utf8'));
	} catch {
		return badRequest(`Invalid ${label} JSON`);
	}
}

function addModule(
	found: Map<string, BenchmarkManifestModule>,
	rawId: unknown,
	rawPath?: unknown
): void {
	const id = optText(rawId);
	if (!id) return;
	const targetId = safeIdSchema.parse(id);
	const rawRel = optText(rawPath);
	const sourcePath = rawRel ? safeRelativePathSchema.parse(rawRel) : undefined;
	const prev = found.get(targetId);
	if (!prev) found.set(targetId, sourcePath ? { targetId, sourcePath } : { targetId });
	else if (!prev.sourcePath && sourcePath) found.set(targetId, { targetId, sourcePath });
}

function collectObjectEntry(found: Map<string, BenchmarkManifestModule>, entry: unknown): void {
	if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return;
	const row = entry as Record<string, unknown>;
	addModule(found, row.targetId ?? row.id ?? row.name ?? row.part, row.sourcePath ?? row.path);
	if (Array.isArray(row.sharedDependencies)) collectList(found, row.sharedDependencies);
}

function collectList(found: Map<string, BenchmarkManifestModule>, value: unknown): void {
	if (!Array.isArray(value)) return;
	for (const entry of value) {
		if (typeof entry === 'string') addModule(found, entry);
		else collectObjectEntry(found, entry);
	}
}

function collectManifest(found: Map<string, BenchmarkManifestModule>, raw: unknown): void {
	if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return;
	const obj = raw as Record<string, unknown>;
	for (const key of ['parts', 'sections', 'shared', 'modules']) collectList(found, obj[key]);
}

/** Discover every module declared in manifest, plan, prepared targets, receipts, or expectedModules. */
export function discoverManifestModules(
	root: string,
	request: FactoryJsonRecord
): BenchmarkManifestModule[] {
	const found = new Map<string, BenchmarkManifestModule>();
	collectManifest(found, request.manifest);
	const manifestPath = optText(request.manifestPath);
	if (manifestPath) {
		const resolvedRoot = resolve(root);
		const resolvedPath = resolve(resolvedRoot, manifestPath);
		if (resolvedPath !== resolvedRoot && !resolvedPath.startsWith(resolvedRoot + sep)) {
			badRequest('manifestPath escapes repository root');
		}
		collectManifest(found, readJsonNoSymlink(resolvedPath, 'manifest file'));
	}
	collectManifest(found, request.approvedPlan);
	collectList(found, request['prepared-targets']);
	const initial = request['initial-receipt'] as Record<string, unknown> | undefined;
	if (initial && typeof initial === 'object') {
		for (const key of ['plannedPartNames', 'plannedParts', 'parts'])
			collectList(found, initial[key]);
	}
	const landed = request['landed-parts'] as Record<string, unknown> | undefined;
	if (landed && typeof landed === 'object') collectList(found, landed.parts);
	collectList(found, request.expectedModules);
	return [...found.values()];
}
