// @harness-uid u_kw7hf3onif
import { posix } from 'node:path';
import type { BuildRows } from '../buildPartRows.types';
import type { LayoutCopy, LayoutMark } from './partLayout.types';
import type { PartRenderer, RowFailure, Viewport } from './partTester.types';

const scoped = /\bsvelte-[\w-]+/g;
/** The first element of rendered markup, past Svelte's hydration comments. */
const rootTag = /^(?:\s|<!--[\s\S]*?-->)*(<[\w-]+[^>]*>)/;
const named = /\bdata-harness-component="([\w-]+)"/;

/**
 * Pure: the selectors that tell a component's own elements in its markup alone. Only its root's
 * declared name counts: a child component it renders names elements other pages draw too.
 */
function ownSelectors(body: string): string[] {
	const classes = (body.match(scoped) ?? []).map((mark) => `.${mark}`);
	const name = body.match(rootTag)?.[1].match(named)?.[1];
	const root = name ? [`[data-harness-component="${name}"]`] : [];
	return [...new Set([...classes, ...root])];
}
const told = 3;

/**
 * Pure: the shared layout parts a part must use, as its check names them in `--layouts`: a JSON
 * list of plan name and file, each with the rows the build fixed for that layout part.
 */
export function askedLayouts(given: string | undefined, fixed: BuildRows): LayoutMark[] {
	const pairs = given ? (JSON.parse(given) as [string, string][]) : [];
	return pairs.map(([name, target]) => {
		const part = fixed.parts.find((part) => part.part === name);
		return {
			name,
			target,
			marks: [],
			rows: part?.rows ?? [],
			...(part?.view ? { view: part.view } : {})
		};
	});
}

/**
 * Pure: keeps every shared layout's own marks so sibling components' elements are never flagged as
 * copies, while checking rows only at the viewport where the design draws that layout part.
 */
export function layoutsAt(
	layouts: LayoutMark[] = [],
	viewport: Viewport,
	desktop: Viewport
): LayoutMark[] {
	return layouts.map((layout) => {
		const shown = layout.view ?? desktop;
		const match = shown.width === viewport.width && shown.height === viewport.height;
		return match ? layout : { ...layout, rows: [] };
	});
}

/**
 * The marks of each layout part: the shared component is rendered alone, with its own example,
 * and the scoped classes Svelte put on its elements and the component names its elements declare
 * tell those elements wherever it is rendered. Global rules leave an element without a scoped
 * class; the named element around it still marks it. One that cannot be rendered alone has none.
 */
export async function layoutMarks(layouts: LayoutMark[] = [], renderer: PartRenderer) {
	const marked = layouts.map(async (layout): Promise<LayoutMark> => {
		try {
			const part = await renderer.part(layout.target);
			const { body } = part.html(part.example ?? {});
			return { ...layout, marks: ownSelectors(body) };
		} catch {
			return layout;
		}
	});
	return Promise.all(marked);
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
