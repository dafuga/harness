// @harness-uid u_kw7hf3onif
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type {
	CropEntry,
	RunElementTree,
	SheetCropPlan,
	SheetDuplicateFinding
} from './identicalCropFindings.types';
import { isListPartName } from './listPartCrop';
import type { Picture } from './part-tester/partPicture.types';
import { pngPixels } from './part-tester/pngPixels';
import { isSingleItemContainerIds } from './sharedReuseFaults';
import { isActionButtonElementMatch, isCatalogActionButtonMatch } from './sharedLibraryCatalog';
import { isWrapperFrame } from './wrapperFrameCrop';

const MAX_DIM_DELTA = 4;
const MIN_AREA_RATIO = 0.92;
const MAX_CHANNEL_DIFF = 8;
const MAX_DIFF_RATIO = 0.02;

/** True only when a shared wrapper frame wraps 2+ distinct main page sections (not a shared card). */
export function isMultiUseMainWrapper(
	a: string,
	b: string,
	plan: SheetCropPlan | undefined
): boolean {
	if (!plan) return false;
	const mainNames = new Set(plan.main.slice(1).map((m) => m.name ?? m.image ?? ''));
	const sharedByName = new Map(plan.shared.map((s) => [s.name ?? s.image ?? '', s]));
	const wrapsMain = (targetName: string, wrapperName: string) => {
		if (!mainNames.has(targetName) || isListPartName(targetName)) return false;
		const wrapper = sharedByName.get(wrapperName);
		return Boolean(
			wrapper &&
			isWrapperFrame(wrapperName) &&
			wrapper.usedBy?.includes(targetName) &&
			wrapper.usedBy.length > 1
		);
	};
	return wrapsMain(a, b) || wrapsMain(b, a);
}

function tryDecodePng(bytes: Buffer): Picture | undefined {
	try {
		return pngPixels(bytes);
	} catch {
		return undefined;
	}
}

function pixelDiffers(a: Uint8Array, b: Uint8Array, i: number, j: number): boolean {
	for (let c = 0; c < 4; c++) {
		if (Math.abs(a[i + c] - b[j + c]) > MAX_CHANNEL_DIFF) return true;
	}
	return false;
}

function nearIdenticalPixels(a: Picture, b: Picture): boolean {
	if (Math.abs(a.width - b.width) > MAX_DIM_DELTA || Math.abs(a.height - b.height) > MAX_DIM_DELTA)
		return false;
	const [minW, minH] = [Math.min(a.width, b.width), Math.min(a.height, b.height)];
	const [maxW, maxH] = [Math.max(a.width, b.width), Math.max(a.height, b.height)];
	if (!minW || !minH || (minW * minH) / (maxW * maxH) < MIN_AREA_RATIO) return false;
	const maxDiff = Math.floor(minW * minH * MAX_DIFF_RATIO);
	let diff = 0;
	for (let y = 0; y < minH; y++) {
		for (let x = 0; x < minW; x++) {
			if (pixelDiffers(a.data, b.data, (y * a.width + x) * 4, (y * b.width + x) * 4)) {
				if (++diff > maxDiff) return false;
			}
		}
	}
	return true;
}

export async function readOptionalRunTree(run: string): Promise<RunElementTree | undefined> {
	const [elText, visText] = await Promise.all([
		readFile(join(run, 'elements.json'), 'utf8').catch(() => undefined),
		readFile(join(run, 'visual-review.json'), 'utf8').catch(() => undefined)
	]);
	if (!elText || !visText) return undefined;
	try {
		const elements = JSON.parse(elText);
		const visual = JSON.parse(visText);
		if (!Array.isArray(elements) || !Array.isArray(visual)) return undefined;
		const vis = new Map<string, string[]>(
			visual.map((v: { image?: string; elementIds?: string[] }) => [
				v.image ?? '',
				v.elementIds ?? []
			])
		);
		const knownIds = new Set<string>(elements.map((e: { id?: string }) => e.id ?? ''));
		return { elements, knownIds, vis };
	} catch {
		return undefined;
	}
}

async function loadCropEntries(run: string, plan: SheetCropPlan): Promise<CropEntry[]> {
	const rows = [...plan.main.slice(1), ...plan.shared, ...(plan.layout ?? [])];
	const entries: CropEntry[] = [];
	for (const row of rows) {
		if (!row.image) continue;
		const bytes = await readFile(join(run, row.image)).catch(() => undefined);
		if (!bytes) continue;
		entries.push({
			name: row.name ?? row.image,
			image: row.image,
			sha256: createHash('sha256').update(bytes).digest('hex'),
			pic: tryDecodePng(bytes)
		});
	}
	return entries;
}

function isSingleItemExempt(a: CropEntry, b: CropEntry, tree: RunElementTree | undefined): boolean {
	if (!tree) return false;
	const [idsA, idsB] = [tree.vis.get(a.image) ?? [], tree.vis.get(b.image) ?? []];
	if (idsA.length !== 1 || idsB.length !== 1) return false;
	return (
		tree.knownIds.has(idsA[0]) &&
		tree.knownIds.has(idsB[0]) &&
		isSingleItemContainerIds(tree.elements, idsA, idsB)
	);
}

function comparePair(
	a: CropEntry,
	b: CropEntry,
	plan: SheetCropPlan,
	tree: RunElementTree | undefined
): SheetDuplicateFinding | undefined {
	if (isMultiUseMainWrapper(a.name, b.name, plan) || isSingleItemExempt(a, b, tree))
		return undefined;
	if (a.sha256 === b.sha256) {
		return {
			category: 'duplicate-crop',
			parts: [a.name, b.name],
			reason: `${a.name} and ${b.name} have byte-identical crops (sha256 ${a.sha256.slice(0, 12)}): one element must not be planned as two parts.`
		};
	}
	if (a.pic && b.pic && nearIdenticalPixels(a.pic, b.pic)) {
		return {
			category: 'duplicate-crop',
			parts: [a.name, b.name],
			reason: `${a.name} and ${b.name} have near-identical crops: one element must not be planned as two parts.`
		};
	}
	return undefined;
}

/** Deterministic parts-sheet findings when two parts have byte-identical or near-identical crops. */
const nonActionButtonReasonRe =
	/\b(?:segmented|toggle|tablist|tabs?|switch|chip|badge|pill|input|textarea|select|dropdown|checkbox|radio|icon-?only|card|list|link|breadcrumb|menu)\b/i;

function matchesActionButtonElement(
	part: { name?: string; image?: string },
	tree: RunElementTree | undefined
): boolean {
	if (!tree || !part.image || !part.name) return true;
	return isActionButtonElementMatch(part.name, tree.vis.get(part.image) ?? [], tree.elements);
}

/** True when a part-type finding falsely flags a valid catalog action-button match (e.g. ActionButton -> TextButton). */
export function isValidCatalogActionButtonFinding(
	finding: { category: string; parts: string[]; reason: string },
	plan: SheetCropPlan | undefined,
	tree: RunElementTree | undefined
): boolean {
	if (!plan || finding.category !== 'part-type' || finding.parts.length !== 1) return false;
	if (nonActionButtonReasonRe.test(finding.reason)) return false;
	const part = plan.shared.find((s) => s.name === finding.parts[0]);
	return Boolean(
		part?.name &&
		part.designMatch &&
		isCatalogActionButtonMatch(part.name, part.designMatch) &&
		matchesActionButtonElement(part, tree)
	);
}

export async function identicalCropSheetFindings(
	run: string,
	plan: SheetCropPlan | undefined
): Promise<SheetDuplicateFinding[]> {
	if (!plan) return [];
	const [entries, tree] = await Promise.all([loadCropEntries(run, plan), readOptionalRunTree(run)]);
	const findings: SheetDuplicateFinding[] = [];
	for (let i = 0; i < entries.length; i++) {
		for (let j = i + 1; j < entries.length; j++) {
			const finding = comparePair(entries[i], entries[j], plan, tree);
			if (finding) findings.push(finding);
		}
	}
	return findings;
}
