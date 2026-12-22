import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { PNG } from 'pngjs';
import { z } from 'zod';
import { summarizeDesignDifferences } from '../factoryRunUiDesignDiffSummary';
import type {
	MeasuredBox,
	MeasuredBoxDelta,
	RefineDiagnosticsResult,
	RefineMeasurementInput,
	WorstCropDiagnostic
} from './existingUiDiagnostics.types';

const boxSchema = z.object({ x: z.number(), y: z.number(), width: z.number(), height: z.number() });
const boxDeltaSchema = z.object({
	label: z.string(),
	expected: boxSchema,
	actual: boxSchema,
	dx: z.number(),
	dy: z.number(),
	dw: z.number(),
	dh: z.number()
});

/** What a capture run reports for each picture of a page. */
export const refineMeasurementsSchema = z
	.array(
		z.object({
			part: z.string(),
			state: z.string(),
			viewport: z.enum(['phone', 'desktop']),
			match: z.number().min(0).max(100),
			expected: z.array(z.number()),
			actual: z.array(z.number()),
			diffImage: z.string().optional(),
			referenceImage: z.string().optional(),
			actualImage: z.string().optional(),
			boxDeltas: z.array(boxDeltaSchema).optional()
		})
	)
	.min(1)
	.max(500);

function resolveLocalFile(root: string, file?: string): string | undefined {
	if (!file) return undefined;
	const full = resolve(root, file);
	return existsSync(full) ? full : undefined;
}

function isContentPixel(png: PNG, x: number, y: number, bg: [number, number, number]): boolean {
	const o = (y * png.width + x) * 4;
	const alpha = png.data[o + 3] ?? 255;
	if (alpha <= 16) return false;
	const delta =
		Math.abs((png.data[o] ?? 0) - bg[0]) +
		Math.abs((png.data[o + 1] ?? 0) - bg[1]) +
		Math.abs((png.data[o + 2] ?? 0) - bg[2]);
	return delta > 36;
}

function foregroundBox(png: PNG): MeasuredBox {
	const bg: [number, number, number] = [png.data[0] ?? 0, png.data[1] ?? 0, png.data[2] ?? 0];
	let minX = png.width;
	let minY = png.height;
	let maxX = -1;
	let maxY = -1;
	const step = Math.max(1, Math.floor(Math.min(png.width, png.height) / 300));
	for (let y = 0; y < png.height; y += step) {
		for (let x = 0; x < png.width; x += step) {
			if (!isContentPixel(png, x, y, bg)) continue;
			minX = Math.min(minX, x);
			minY = Math.min(minY, y);
			maxX = Math.max(maxX, x);
			maxY = Math.max(maxY, y);
		}
	}
	if (maxX < minX || maxY < minY) return { x: 0, y: 0, width: png.width, height: png.height };
	return { x: minX, y: minY, width: maxX - minX + 1, height: maxY - minY + 1 };
}

export function computeImageBoxDeltas(refPng: PNG, actPng: PNG): MeasuredBoxDelta[] {
	const deltas: MeasuredBoxDelta[] = [];
	const expSize: MeasuredBox = { x: 0, y: 0, width: refPng.width, height: refPng.height };
	const actSize: MeasuredBox = { x: 0, y: 0, width: actPng.width, height: actPng.height };
	if (expSize.width !== actSize.width || expSize.height !== actSize.height) {
		deltas.push({
			label: 'crop-frame',
			expected: expSize,
			actual: actSize,
			dx: 0,
			dy: 0,
			dw: actSize.width - expSize.width,
			dh: actSize.height - expSize.height
		});
	}
	const refContent = foregroundBox(refPng);
	const actContent = foregroundBox(actPng);
	deltas.push({
		label: 'content-bounds',
		expected: refContent,
		actual: actContent,
		dx: actContent.x - refContent.x,
		dy: actContent.y - refContent.y,
		dw: actContent.width - refContent.width,
		dh: actContent.height - refContent.height
	});
	return deltas;
}

function cropCandidates(
	root: string,
	planDir: string,
	m: RefineMeasurementInput,
	cropFiles: ReadonlyMap<string, string>
) {
	const prefix = m.part.endsWith('Page') ? 'page' : 'component';
	const cropId = `${prefix}-${m.part}-${m.state}-${m.viewport}`;
	const cacheBase = resolve(root, 'packages/hub/.cache/unit-candidates', cropId);
	const refRel = cropFiles.get(cropId);
	return {
		cropId,
		diffPath:
			resolveLocalFile(root, m.diffImage) ?? resolveLocalFile(root, cacheBase + '.diff.png'),
		actualPath: resolveLocalFile(root, m.actualImage) ?? resolveLocalFile(root, cacheBase + '.png'),
		refPath:
			resolveLocalFile(root, m.referenceImage) ??
			(refRel ? resolveLocalFile(planDir, refRel) : undefined)
	};
}

function analyzeCrop(
	root: string,
	planDir: string,
	m: RefineMeasurementInput,
	cropFiles: ReadonlyMap<string, string>
): { diagnostic: WorstCropDiagnostic; diffPath?: string; refPath?: string } {
	const { cropId, diffPath, actualPath, refPath } = cropCandidates(root, planDir, m, cropFiles);
	const boxDeltas: MeasuredBoxDelta[] = [...(m.boxDeltas ?? [])];
	let diffSummary = `Match ${m.match.toFixed(2)}%`;
	let regions: string[] = [];
	if (refPath && actualPath) {
		try {
			const refPng = PNG.sync.read(readFileSync(refPath));
			const actPng = PNG.sync.read(readFileSync(actualPath));
			const analyzed = summarizeDesignDifferences(refPng, actPng, m.match);
			diffSummary = analyzed.summary;
			regions = analyzed.differences.map((d) => d.summary);
			boxDeltas.push(...computeImageBoxDeltas(refPng, actPng));
		} catch {
			/* Keep measurement fallback if PNG decode fails. */
		}
	}
	return {
		diagnostic: {
			cropId,
			part: m.part,
			state: m.state,
			viewport: m.viewport,
			match: m.match,
			diffSummary,
			regions,
			boxDeltas,
			attachedImages: []
		},
		diffPath,
		refPath
	};
}

export function collectRefineDiagnostics(
	root: string,
	planPath: string,
	cropFiles: ReadonlyMap<string, string>,
	measurements: readonly RefineMeasurementInput[]
): RefineDiagnosticsResult {
	const planDir = dirname(resolve(root, planPath));
	const failing = measurements.filter((m) => m.match < 90);
	const ranked = [...(failing.length ? failing : measurements)]
		.sort((a, b) => a.match - b.match)
		.slice(0, 3);
	const worstCrops: WorstCropDiagnostic[] = [];
	const images: string[] = [];
	for (const [index, m] of ranked.entries()) {
		const { diagnostic, diffPath, refPath } = analyzeCrop(root, planDir, m, cropFiles);
		if (diffPath && images.length < 3) {
			images.push(diffPath);
			diagnostic.attachedImages.push(`diff:${diagnostic.cropId}`);
		}
		if (index === 0 && refPath && images.length < 3) {
			images.push(refPath);
			diagnostic.attachedImages.push(`reference:${diagnostic.cropId}`);
		}
		worstCrops.push(diagnostic);
	}
	return { worstCrops, images };
}
