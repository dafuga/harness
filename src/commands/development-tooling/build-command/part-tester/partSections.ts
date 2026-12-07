// @harness-uid u_kw7hf3onif
import type { DesignBox } from '../buildPartRows.types';
import type {
	PartSection,
	PlannedSections as Planned,
	SectionSize as Size
} from './partSections.types';

/** More rows than this make sections too small to tell apart by eye: a grid is used instead. */
const mostPlanSections = 16;

/** The room, in pixels, a row's section keeps around its box: a focus ring or border lies there. */
const sectionRoom = 2;

/** About how wide and tall one cell of the fallback grid is, in pixels. */
const gridCell = 120;

const between = (value: number, least: number, most: number) =>
	Math.min(most, Math.max(least, value));

/** A box cut to the part's size, or nothing when none of it lies inside. */
function inside(box: DesignBox, { width, height }: Size): DesignBox | undefined {
	const [left, top] = [between(box.x, 0, width), between(box.y, 0, height)];
	const right = between(box.x + box.width, 0, width);
	const bottom = between(box.y + box.height, 0, height);
	if (right <= left || bottom <= top) return undefined;
	return { x: left, y: top, width: right - left, height: bottom - top };
}

/** Pure: a fixed grid over a part of this size, in cells of about 120 pixels. */
export function gridSections({ width, height }: Size): PartSection[] {
	const columns = between(Math.round(width / gridCell), 1, 4);
	const lines = between(Math.round(height / gridCell), 1, 6);
	const [wide, tall] = [width / columns, height / lines];
	const cells: PartSection[] = [];
	for (let line = 0; line < lines; line++)
		for (let column = 0; column < columns; column++) {
			const [x, y] = [Math.round(column * wide), Math.round(line * tall)];
			const box = {
				...{ x, y },
				width: Math.round((column + 1) * wide) - x,
				height: Math.round((line + 1) * tall) - y
			};
			cells.push({ name: `row ${line + 1}, column ${column + 1}`, box });
		}
	return cells;
}

/** A row's box measured from the part's corner, with the room a section keeps around it. */
const roomy = (box: DesignBox, origin: { x: number; y: number }): DesignBox => ({
	x: box.x - origin.x - sectionRoom,
	y: box.y - origin.y - sectionRoom,
	width: box.width + 2 * sectionRoom,
	height: box.height + 2 * sectionRoom
});

/** The plan's rows as sections inside the part, one a box, each under a name of its own. */
function rowSections({ rows, box, region }: Planned, size: Size): PartSection[] {
	const origin = box ?? region ?? { x: 0, y: 0 };
	const sections = new Map<string, PartSection>();
	const names = new Map<string, number>();
	for (const row of rows) {
		const held = inside(roomy(row.box, origin), size);
		if (!held) continue;
		const key = [held.x, held.y, held.width, held.height].join(',');
		if (sections.has(key)) continue;
		const said = (row.value || row.id).slice(0, 40);
		const count = (names.get(said) ?? 0) + 1;
		names.set(said, count);
		sections.set(key, { name: count > 1 ? `${said} (${count})` : said, box: held });
	}
	return [...sections.values()];
}

/**
 * Pure: the sections a part's pictures are held against each other in. The plan's rows give
 * them: each row's box is one, and what lies around them all is one more, the surround. A part
 * whose plan names no row inside it, or too many to tell apart, is split into a fixed grid.
 */
export function planSections(
	planned: Planned,
	size: Size
): { source: 'plan' | 'grid'; sections: PartSection[] } {
	const named = rowSections(planned, size);
	if (!named.length || named.length > mostPlanSections)
		return { source: 'grid', sections: gridSections(size) };
	const surround: PartSection = {
		name: 'surround',
		box: { x: 0, y: 0, ...size },
		without: named.map((section) => section.box)
	};
	return { source: 'plan', sections: [...named, surround] };
}
