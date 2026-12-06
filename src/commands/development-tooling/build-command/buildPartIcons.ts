// @harness-uid u_kw7hf3onif
import { matchHubIcon } from '../../../../packages/reports/src/utils/shared-primitives/hubIcons';
import type { designTree } from './buildDesignTree';
import type { DesignElement } from './buildPartRows.types';
import type { ElementLooks } from './designLook.types';
import type { PartIcon } from './part-tester/partIcon.types';
import type { RootStyle } from './part-tester/partStyle.types';

type Tree = ReturnType<typeof designTree>;

/** What a part's icons are read from: the artboard's looks, the tree, its crop roots and its rows. */
export interface IconSource {
	looks: ElementLooks;
	tree: Tree;
	/** The design elements at the root of the part's crop. */
	roots: string[];
	/** The design elements the part holds a row for: each is judged as that row. */
	rows: Set<string>;
}

const tidy = (text: string) => text.replace(/\s+/g, ' ').trim();

/** Pure: the words an element and everything under it draw. */
export const wordsOf = (tree: Tree, id: string) =>
	tidy(
		tree
			.under(id)
			.map((element) => element.text)
			.join(' ')
	);

/**
 * The tile of an icon: the nearest box above it, under the part's crop root, that paints a
 * background or a border and holds this icon alone: no other icon, no words, and no row of its
 * own (a named control is judged as its row, the crop root as the part). A box that moved, or
 * one the artboard gave no look for, ends the search. Its padding is left out: a build may
 * centre the icon any way.
 */
function iconTile(icon: DesignElement, source: IconSource): RootStyle | undefined {
	const { looks, tree, roots, rows } = source;
	for (
		let at = tree.byId.get(icon.parent);
		at && !roots.includes(at.id);
		at = tree.byId.get(at.parent)
	) {
		const held = tree.under(at.id).filter((inside) => looks.get(inside.id)?.icon).length;
		if (held !== 1 || rows.has(at.id) || wordsOf(tree, at.id) || !looks.has(at.id))
			return undefined;
		const { width, height, background, border, radius } = looks.get(at.id)?.style ?? {};
		if (width === undefined) continue;
		const drawn = { width, height, background, border, radius };
		const kept = Object.entries(drawn).filter(([, value]) => value !== undefined);
		return { id: at.id, ...Object.fromEntries(kept) };
	}
	return undefined;
}

/**
 * Pure: the icons of a region as the contract names them: each with its outline, markup, colour
 * and size as the artboard draws it, the words of the nearest box under the part's roots, and
 * the tile the design paints around it alone.
 */
export function partIcons(region: DesignElement[], source: IconSource): PartIcon[] {
	const { looks, tree, roots } = source;
	return region.flatMap((element) => {
		const icon = looks.get(element.id)?.icon;
		if (!icon) return [];
		let words = '';
		for (let at = tree.byId.get(element.parent); at && !words && !roots.includes(at.id); )
			[words, at] = [wordsOf(tree, at.id), tree.byId.get(at.parent)];
		const said = words.length > 48 ? `${words.slice(0, 45)}...` : words;
		const tile = iconTile(element, source);
		const name = matchHubIcon({ name: icon.name, mark: icon.mark, by: said });
		const more = {
			...(name ? { name } : {}),
			...(said ? { by: said } : {}),
			...(tile ? { tile } : {})
		};
		return [{ id: element.id, box: element.rect, ...icon, ...more }];
	});
}
