import type { PNG } from 'pngjs';
import { z } from 'zod';
import { checkedSheetLabel, labelKey } from './factoryRunSheetLabels';

// Native-pixel layout of factoryPlanPartsSheet. A renderer layout change must be verified here too.
const layout = { margin: 24, header: 64, label: 52, rowGap: 72 };
const id = z.string().min(1).max(160);
const metadata = { componentName: z.string().optional() };
const plan = z.object({
	dir: z.string(),
	parts: z.array(id).min(1).max(100),
	sections: z.array(z.object({ ...metadata, id, title: z.string() })),
	shared: z.array(z.object({ ...metadata, name: id }))
});
const checked = z.array(
	z.object({
		id,
		artboardId: id,
		status: z.literal('pass'),
		issues: z.array(z.unknown()).length(0)
	})
);
const captures = z
	.array(z.object({ id, png: z.string() }))
	.min(1)
	.max(64);
const boxes = z.record(z.string(), z.unknown());
const size = z.number().int().positive();
const offset = z.number().int().nonnegative();
const box = z.object({
	x: offset,
	y: offset,
	width: size,
	height: size,
	artboardId: id.optional()
});

function invalid(): never {
	throw Object.assign(new Error('Missing or mismatched UI plan sheet rows.'), {
		code: 'INVALID_INPUT'
	});
}

function orderedRows(json: string, dir: string) {
	const saved = plan.parse(JSON.parse(json));
	const rows = [
		...saved.sections.map(({ id, title, componentName }) => ({
			partId: id,
			kind: 'section',
			title,
			componentName
		})),
		...saved.shared.map(({ name, componentName }) => ({
			partId: name,
			kind: 'shared',
			componentName
		}))
	];
	const unique = new Set(saved.parts.map(labelKey));
	if (saved.dir !== dir || unique.size !== rows.length || saved.parts.length !== rows.length)
		invalid();
	return rows.map((row, i) => {
		if (row.partId !== saved.parts[i]) invalid();
		return { row: String(i + 1).padStart(2, '0'), ...row };
	});
}

function sourceBoards(value: unknown, decode: (png: string) => PNG) {
	const boards = captures.parse(value);
	const byId = new Map(boards.map((b) => [b.id, b.png]));
	if (byId.size !== boards.length) invalid();
	const decoded = new Map<string, PNG>();
	let remaining = 32_000_000;
	return (id: string) => {
		const encoded = byId.get(id);
		if (!encoded) invalid();
		const existing = decoded.get(id);
		if (existing) return existing;
		const source = decode(encoded);
		remaining -= source.width * source.height;
		if (remaining < 0) invalid();
		decoded.set(id, source);
		return source;
	};
}

function matchedCrops(input: Record<string, unknown>, count: number) {
	const rows = checked.parse(input['vision-checked crops']);
	const ids = new Map(rows.map((row) => [row.id, row.artboardId]));
	if (rows.length !== count || ids.size !== count) invalid();
	const crops = boxes.parse(input['union bounding box crops']);
	const shared = boxes.parse(crops['shared components'] ?? {});
	return (part: string) => {
		const matches = [crops, shared].filter((group) => Object.hasOwn(group, part));
		if (matches.length !== 1) invalid();
		const crop = box.parse(matches[0][part]);
		const artboardId = ids.get(part);
		if (!artboardId || (crop.artboardId !== undefined && crop.artboardId !== artboardId)) invalid();
		return { ...crop, artboardId };
	};
}

// factoryPlanPartsSheet places native-resolution crops below the numbered labels.
// Compare every scanline, including alpha. Matching the source says nothing about completeness.
function checkPixels(sheet: PNG, top: number, source: PNG, crop: z.infer<typeof box>) {
	const { x, y, width, height } = crop;
	if (
		x + width > source.width ||
		y + height > source.height ||
		width + 2 * layout.margin > sheet.width ||
		top + height > sheet.height
	)
		invalid();
	for (let line = 0; line < height; line++) {
		const start = ((y + line) * source.width + x) * 4;
		const target = ((top + line) * sheet.width + layout.margin) * 4;
		const pixels = source.data.subarray(start, start + width * 4);
		if (!pixels.equals(sheet.data.subarray(target, target + width * 4))) invalid();
	}
}

export function verifiedSheetRows(
	input: Record<string, unknown>,
	saved: { dir: string; json: string },
	sheet: PNG,
	decode: (png: string) => PNG
) {
	try {
		const rows = orderedRows(saved.json, saved.dir);
		const cropFor = matchedCrops(input, rows.length);
		const boardFor = sourceBoards(input['artboard captures'], decode);
		let y = layout.header;
		const verified = rows.map((row) => {
			const label = checkedSheetLabel(sheet, y, row.row, row.partId);
			const crop = cropFor(row.partId);
			checkPixels(sheet, y + layout.label, boardFor(crop.artboardId), crop);
			y += crop.height + layout.rowGap;
			return { ...row, ...label };
		});
		if (y !== sheet.height) invalid();
		return verified;
	} catch {
		return invalid();
	}
}
