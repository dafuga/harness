// @harness-uid u_kw7hf3onif
import { z } from 'zod';
import { ExpectedCliError } from '../../../core/errors';

const text = z.string().trim().min(1);
const box = z.object({
	x: z.int().nonnegative(),
	y: z.int().nonnegative(),
	width: z.int().positive(),
	height: z.int().positive()
});
const sample = box.extend({ selector: text });
const viewport = z.object({
	id: text,
	width: z.int().positive(),
	height: z.int().positive(),
	domBounds: z.array(sample).min(1)
});

function index(board: z.infer<typeof viewport>) {
	const entries = new Map<string, z.infer<typeof box>>();
	for (const row of board.domBounds) {
		if (
			entries.has(row.selector) ||
			row.selector.includes(',') ||
			row.x + row.width > board.width ||
			row.y + row.height > board.height ||
			(row.width === board.width && row.height === board.height)
		)
			throw new ExpectedCliError('Invalid or ambiguous measured crop instance.');
		entries.set(row.selector, row);
	}
	return entries;
}

// Compare all four edges. Never replace, clip or invent a model-proposed rectangle.
function tight(entries: ReturnType<typeof index>, selectors: string[], crop: z.infer<typeof box>) {
	const rows = selectors.flatMap((selector) => entries.get(selector) ?? []);
	return (
		rows.length === selectors.length &&
		crop.x === Math.min(...rows.map((r) => r.x)) &&
		crop.y === Math.min(...rows.map((r) => r.y)) &&
		crop.x + crop.width === Math.max(...rows.map((r) => r.x + r.width)) &&
		crop.y + crop.height === Math.max(...rows.map((r) => r.y + r.height))
	);
}

function intersects(a: z.infer<typeof box>, b: z.infer<typeof box>) {
	return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

// Shared examples may be part of a section. Only compare peer sections in one coordinate space.
export function overlappingSections(
	crops: Record<string, z.infer<typeof box> & { artboardId: string }>,
	shared: ReadonlySet<string>
) {
	const sections = Object.keys(crops)
		.filter((key) => !shared.has(key))
		.map((key) => crops[key]);
	return sections.some((a, i) =>
		sections.some((b, j) => j < i && a.artboardId === b.artboardId && intersects(a, b))
	);
}

// A title may itself be sampled on a different board. Check only this capture's measured tags.
function cutsHeading(entries: ReturnType<typeof index>, crop: z.infer<typeof box>) {
	for (const [selector, rect] of entries) {
		if (!/(?:^| > )h[1-6](?=[.#:]|$)[^ >]*$/.test(selector) || !intersects(rect, crop)) continue;
		if (
			rect.x < crop.x ||
			rect.y < crop.y ||
			rect.x + rect.width > crop.x + crop.width ||
			rect.y + rect.height > crop.y + crop.height
		)
			return true;
	}
	return false;
}

export function measuredCrops(raw: unknown) {
	if (!Array.isArray(raw) || !raw.some((b) => b && Object.hasOwn(b, 'domBounds'))) return undefined;
	const boards = z.array(viewport).safeParse(raw);
	if (!boards.success) throw new ExpectedCliError('Missing measured DOM bounds.');
	const byId = new Map(boards.data.map((b) => [b.id, index(b)]));
	if (byId.size !== boards.data.length) throw new ExpectedCliError('Duplicate measured board ID.');
	return (
		selector: string,
		shared: boolean,
		crop: z.infer<typeof box> & { artboardId: string }
	) => {
		const entries = byId.get(crop.artboardId);
		const selected = selector.split(',').map((s) => s.trim());
		if (!entries || new Set(selected).size !== selected.length) return false;
		if (shared && selected.length !== 1) return false;
		return tight(entries, selected, crop) && (shared || !cutsHeading(entries, crop));
	};
}
