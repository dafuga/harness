// @harness-uid u_kw7hf3onif
import { posix } from 'node:path';
import type { BuildRows } from '../buildPartRows.types';
import type { LayoutCopy, LayoutMark } from './partLayout.types';
import type { PartRenderer, RowFailure } from './partTester.types';

const scoped = /\bsvelte-[\w-]+/g;
const told = 3;

/**
 * Pure: the shared layout parts a part must use, as its check names them in `--layouts`: a JSON
 * list of plan name and file, each with the rows the build fixed for that layout part.
 */
export function askedLayouts(given: string | undefined, fixed: BuildRows): LayoutMark[] {
	const pairs = given ? (JSON.parse(given) as [string, string][]) : [];
	return pairs.map(([name, target]) => {
		const found = fixed.parts.find((part) => part.part === name);
		const rows = found?.rows ?? [];
		const phoneOnly = Boolean(found?.phoneOnly ?? (found?.view && found.view.width <= 480));
		const height = found?.view?.height;
		const box = found?.box;
		const docked =
			phoneOnly && height !== undefined && box && Math.abs(box.y + box.height - height) <= 2;
		return {
			name,
			target,
			marks: [],
			rows,
			...(phoneOnly ? { phoneOnly } : {}),
			...(docked ? { bottom: height } : {})
		};
	});
}

/**
 * The scoped style classes of each layout part: the shared component is rendered alone, with
 * its own example, and the classes Svelte put on its elements are the mark of those elements
 * wherever the component is rendered. One that cannot be rendered alone has no mark.
 */
export async function layoutMarks(layouts: LayoutMark[] = [], renderer: PartRenderer) {
	const marked = layouts.map(async (layout): Promise<LayoutMark> => {
		try {
			const part = await renderer.part(layout.target);
			const { body } = part.html(part.example ?? {});
			return { ...layout, marks: [...new Set(body.match(scoped) ?? [])] };
		} catch {
			return layout;
		}
	});
	return Promise.all(marked);
}

/** Shared layout parts checked at this viewport: phone-only layouts on phone, desktop on desktop. */
export function layoutsAt(
	layouts: LayoutMark[] | undefined,
	viewportWidth: number,
	name: string
): LayoutMark[] | undefined {
	if (name !== 'example' || !layouts?.length) return undefined;
	const kept = layouts.filter((layout) =>
		viewportWidth <= 480 ? layout.phoneOnly : !layout.phoneOnly
	);
	return kept.length ? kept : undefined;
}

/** Pure: a shared layout drawn against the phone artboard's edge must end at that edge. */
export function layoutPlacementFailures(
	layouts: LayoutCopy[] = [],
	viewport: string
): RowFailure[] {
	return layouts.flatMap(({ name, target, edge }) => {
		if (!edge || (edge.seen !== null && Math.abs(edge.seen - edge.expected) <= 2)) return [];
		return [
			{
				row: target,
				check: 'phone' as const,
				viewport,
				expected: `${name} ends at the bottom of the viewport (${edge.expected}px)`,
				seen: edge.seen === null ? 'no visible layout edge' : `ends at ${edge.seen}px`
			}
		];
	});
}

/**
 * Pure: a part that draws its own copy of a shared layout part beside the shared component. Half
 * of the layout part's rows, or more, drawn outside the component's own elements is a copy: one
 * word a page shares with its sidebar is not.
 */
export function copyFailures(copies: LayoutCopy[] = [], viewport: string): RowFailure[] {
	return copies.flatMap(({ name, target, rows, marked, copies: found }) => {
		if (!found.length || found.length * 2 < rows) return [];
		const file = posix.basename(target);
		const first = found.slice(0, told).map((copy) => `${copy.row} in ${copy.where}`);
		const more = found.length > told ? `, and ${found.length - told} more` : '';
		const how = marked ? 'outside the shared component' : 'a second time';
		return [
			{
				...{ row: target, check: 'compose' as const, viewport },
				expected: `the shared layout component ${file} draws ${name}, once: every page uses the same one and none draws a copy of it`,
				seen: `${found.length} of ${rows} rows of ${name} are drawn ${how}: ${first.join(', ')}${more}`
			}
		];
	});
}
