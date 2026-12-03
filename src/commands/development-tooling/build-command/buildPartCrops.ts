// @harness-uid u_kw7hf3onif
import type { BuildRows } from './buildPartRows.types';
import type { PlanPart } from './buildTask.types';

/**
 * Pure: fix each part's design crop beside its rows, so the shared tester must hold the built
 * picture against it: the picture the plan names for the part, when the plan folder holds it.
 * `held` tells whether it does. A part without a crop picture is not judged on its picture.
 */
export function withCrops(
	rows: BuildRows,
	parts: Pick<PlanPart, 'name' | 'image'>[],
	held: (image: string) => boolean
): BuildRows {
	const images = new Map(parts.map((part) => [part.name, part.image]));
	return {
		...rows,
		parts: rows.parts.map((part) => {
			const image = images.get(part.part);
			return image && held(image) ? { ...part, picture: image } : part;
		})
	};
}
