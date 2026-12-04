// @harness-uid u_kw7hf3onif
import type { TreeNode } from './buildPartCrops.types';
import type { BuildRows, DesignBox, PartRows } from './buildPartRows.types';
import type { PlanPart } from './buildTask.types';

const shownParts = 8;

/**
 * Pure: the box of the design element that holds every row of a part: for a page, the region
 * of the artboard the page itself draws, such as a dialog over the app behind it. None when
 * its rows share no element.
 */
export function commonRegion(rows: PartRows['rows'], tree: TreeNode[]): DesignBox | undefined {
	const known = new Map(tree.map((node) => [node.id, node]));
	const chain = (id: string) => {
		const up: string[] = [];
		for (let at = known.get(id); at; at = known.get(at.parent)) up.unshift(at.id);
		return up;
	};
	const chains = rows.map((row) => chain(row.id)).filter((up) => up.length);
	const [first = []] = chains;
	const shared = first.filter((id, depth) => chains.every((up) => up[depth] === id));
	return known.get(shared.at(-1) ?? '')?.rect;
}

/** Why a part has no design picture: the plan names none, or its folder does not hold it. */
const missing = (image?: string | null) =>
	image ? `the plan folder does not hold ${image}` : 'the plan names no design crop for this part';

/**
 * Pure: fix each part's design picture beside its rows, so the shared tester must hold the
 * built picture against it: the crop the plan names for the part, when the plan folder holds it
 * (`held` tells). A part without one is marked with the reason: it cannot be proven and never
 * passes. A plan folder that holds no picture at all is one from before plans kept their crops:
 * its rows are left as they were, and `noCropBlock` is where such a build stops. A part without
 * a box of its own, the page, gets the region its rows lie in.
 */
export function withCrops(
	rows: BuildRows,
	parts: Pick<PlanPart, 'name' | 'image'>[],
	held: (image: string) => boolean,
	tree: TreeNode[] = []
): BuildRows {
	const images = new Map(parts.map((part) => [part.name, part.image]));
	const pictured = parts.some((part) => part.image && held(part.image));
	const fixed = rows.parts.map((part): PartRows => {
		const image = images.get(part.part);
		const region = part.box ? undefined : commonRegion(part.rows, tree);
		const sized = region ? { ...part, region } : part;
		if (image && held(image)) return { ...sized, picture: image };
		return pictured ? { ...sized, unpictured: missing(image) } : sized;
	});
	return { ...rows, parts: fixed };
}

/**
 * Pure: why no part of a build may start, or nothing when every part has its design picture.
 * A part without one can never pass the shared tester, so no worker is paid to build it.
 */
export function noCropBlock(rows: Pick<BuildRows, 'parts'>, page: string): string | undefined {
	const bare = rows.parts.filter((part) => !part.picture);
	if (!bare.length) return undefined;
	const names = bare.slice(0, shownParts).map((part) => part.part);
	const more = bare.length > shownParts ? `, and ${bare.length - shownParts} more` : '';
	const said = [...new Set(bare.flatMap((part) => part.unpictured ?? []))];
	const why = said.join('; ') || 'the plan folder holds no design picture';
	return `There is no design picture to prove ${bare.length} of ${rows.parts.length} parts of ${page} against (${names.join(', ')}${more}): ${why}. These parts can never pass the shared tester, so no part work was started. Re-plan the page (harness plan page ${page}) and build again.`;
}
