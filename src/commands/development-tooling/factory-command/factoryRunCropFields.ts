// @harness-uid u_kw7hf3onif
import { measuredCrops, overlappingSections } from './factoryRunCropGeometry';
import { z } from 'zod';
import { ExpectedCliError } from '../../../core/errors';

const checked = 'vision-checked crops';
const verdicts = 'crop batch verdicts';
const label = z.string().trim().min(1);
const result = z.enum(['pass', 'fail']);
const input = z.record(label, z.object({ artboardId: label, batchId: label }));

/** Ask for visual observations only. The step retains the actual responsive pictures. */
export function cropReviewFields(crops: unknown) {
	const entries = new Map(Object.entries(input.parse(crops)));
	if (!entries.size) throw new ExpectedCliError('Cannot review an empty crop batch.');
	const batches = new Set([...entries.values()].map((row) => row.batchId));
	const batchId = z.enum([...batches]);
	const row = z.strictObject({
		id: z.enum([...entries.keys()]),
		artboardId: label,
		batchId,
		status: result,
		issues: z.array(label)
	});
	const batch = z.strictObject({ batchId, verdict: result, notes: label });
	const schema = z
		.strictObject({
			[checked]: z.array(row).length(entries.size),
			[verdicts]: z.array(batch).length(batches.size)
		})
		.refine((reply) => {
			const rows = reply[checked];
			if (new Set(rows.map((r) => r.id)).size !== entries.size) return false;
			if (new Set(reply[verdicts].map((r) => r.batchId)).size !== batches.size) return false;
			return rows.every((r) => {
				const source = entries.get(r.id);
				return source?.batchId === r.batchId && source.artboardId === r.artboardId;
			});
		}, 'Review every crop once on its original board and batch, and every batch once.');
	const hint =
		'\nInspect the supplied captures. Return only "vision-checked crops" with one {id,artboardId,batchId,status,issues} per exact crop key and "crop batch verdicts" with one {batchId,verdict,notes} per batch. Use pass or fail, list issues as strings and describe each batch. Do not generate pictures.';
	return { schema, hint, restore: (data: unknown) => data };
}

export const selectionKey = 'selected DOM elements per main section and shared component';
export const cropsKey = 'union bounding box crops';
const board = z.object({ id: label, width: z.number().optional(), height: z.number().optional() });
const coordinates = {
	x: z.int().nonnegative(),
	y: z.int().nonnegative(),
	width: z.int().positive(),
	height: z.int().positive()
};

function plannedKeys(facts: Record<string, unknown>) {
	const sections = z.array(z.object({ id: label })).min(1);
	const shared = z.array(z.object({ name: label })).parse(facts['plan-shared output']);
	const keys = [
		...sections.parse(facts['plan-sections output']).map((s) => s.id),
		...shared.map((s) => s.name)
	];
	if (new Set(keys.map((k) => k.toLowerCase())).size !== keys.length || keys.includes('__proto__'))
		throw new ExpectedCliError('Duplicate or invalid section ID or shared component name.');
	return { keys, shared: new Set(shared.map((s) => s.name)) };
}

function partMap<T extends z.ZodType>(keys: string[], value: T) {
	if (!keys.length) return z.record(label, value);
	return z.strictObject(Object.fromEntries(keys.map((key) => [key, value])));
}

function selectionMap(keys: string[], shared: Set<string>, artboardId: z.ZodType<string>) {
	if (!keys.length) return z.record(label, z.looseObject({ selector: label, artboardId }));
	const section = label.describe(
		'Use one exact domBounds selector or join section selectors with comma and space. Keep the entire tight rectangle disjoint from other sections on this board. Never cut through a heading.'
	);
	const instance = label.describe(
		'For one measured instance copy exactly one domBounds selector. No commas or lists. For a compound use its tight measured parent when the four edges match.'
	);
	const fields = keys.map((key) => {
		const selector = shared.has(key) ? instance : section;
		return [key, z.strictObject({ selector, artboardId })] as const;
	});
	return z.strictObject(Object.fromEntries(fields));
}

function cropDiagnostic(
	crop: { artboardId: string; x: number; y: number; width: number; height: number },
	selectedId: string | undefined,
	boards: z.infer<typeof board>[]
) {
	if (crop.artboardId !== selectedId) return 'E_CROP_BOARD_MISMATCH';
	const match = boards.find((b) => b.id === crop.artboardId);
	if (!match) return boards.length ? 'E_CROP_BOARD_MISMATCH' : undefined;
	const { width, height } = match;
	if ((width && crop.x + crop.width > width) || (height && crop.y + crop.height > height))
		return 'E_CROP_OUT_OF_BOUNDS';
	if (crop.width === width && crop.height === height) return 'E_CROP_FULL_BOARD';
	return undefined;
}

const sectionOverlap = {
	path: [cropsKey],
	params: { diagnostic: 'E_CROP_SECTION_OVERLAP' },
	message: 'Main sections on one capture must have disjoint measured bounds.'
};

export function cropFields(facts?: Record<string, unknown>) {
	const { keys, shared } = facts ? plannedKeys(facts) : { keys: [], shared: new Set<string>() };
	const measured = measuredCrops(facts?.['artboard captures']);
	const boards = z.array(board).parse(facts?.['artboard captures'] ?? []);
	const artboardId = boards.length ? z.enum(boards.map((b) => b.id)) : label;
	const box = { artboardId, ...coordinates };
	const schema = z
		.strictObject({
			[selectionKey]: selectionMap(keys, shared, artboardId),
			[cropsKey]: partMap(
				keys,
				keys.length
					? z
							.strictObject(box)
							.describe(
								'Exact tight union of the selected measured rectangles. Never the entire viewport.'
							)
					: z.looseObject(box)
			)
		})
		.refine((row) => !measured || !overlappingSections(row[cropsKey], shared), sectionOverlap)
		.superRefine((row, ctx) => {
			const { [selectionKey]: selected, [cropsKey]: crops } = row;
			const names = Object.keys(crops);
			if (!names.length || names.length !== Object.keys(selected).length) {
				ctx.addIssue({
					code: 'custom',
					message: 'Selections and crops must match by part.'
				});
				return;
			}
			for (const name of names) {
				const diagnostic = cropDiagnostic(crops[name], selected[name]?.artboardId, boards);
				if (diagnostic)
					ctx.addIssue({ code: 'custom', params: { diagnostic }, message: diagnostic });
				else if (measured && !measured(selected[name].selector, shared.has(name), crops[name]))
					ctx.addIssue({
						code: 'custom',
						path: [selectionKey, name, 'selector'],
						params:
							shared.has(name) && selected[name].selector.includes(',')
								? { diagnostic: 'E_CROP_SHARED_SELECTOR_COUNT' }
								: undefined,
						message: 'Expected the tight measured crop on the selected board.'
					});
			}
		});
	const hint =
		'\nUse two flat maps keyed by exact section ID and shared component name. For every part select a DOM selector and crop its bounding box on the same artboardId. Use integer pixel coordinates, never a full board.';
	return { schema, hint, restore: (data: unknown) => data };
}
