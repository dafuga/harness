// @harness-uid u_kw7hf3onif
import type { DesignPicture } from './designPlanPictures';
import type { PlanSections, Review } from './splitPlanParts.types';

const isOtherKind = (file: string, kind: 'main' | 'shared') =>
	file.startsWith('layout-') ||
	(kind === 'main' ? file.startsWith('shared-') : file.startsWith('main-'));

const matchesKind = (file: string, kind: 'main' | 'shared') =>
	kind === 'main' ? file.startsWith('main-') : file.startsWith('shared-');

function findPictureFor(
	pictures: DesignPicture[],
	name: string,
	kind: 'main' | 'shared',
	used: Set<string>
): DesignPicture | undefined {
	const preferred = pictures.find(
		(p, i) => i > 0 && !used.has(p.file) && p.name === name && matchesKind(p.file, kind)
	);
	if (preferred) return preferred;
	return pictures.find(
		(p, i) => i > 0 && !used.has(p.file) && p.name === name && !isOtherKind(p.file, kind)
	);
}

function findVisualFor(
	visual: Review['visual'],
	file: string,
	name: string,
	used: Set<string>
): Review['visual'][number] | undefined {
	return (
		visual.find((v, i) => i > 0 && !used.has(v.image) && v.image === file) ??
		visual.find((v, i) => i > 0 && !used.has(v.image) && v.name === name)
	);
}

/**
 * Pure: removes dropped main or shared entries from review.pictures and review.visual without
 * touching the primary board (index 0) or pictures belonging to another part kind.
 */
export function dropReviewPictures(
	review: Review,
	dropped: Set<string>,
	kind: 'main' | 'shared'
): string[] {
	if (!dropped.size) return [];
	const removed = new Set<string>();
	for (const [i, pic] of review.pictures.entries()) {
		if (i > 0 && dropped.has(pic.name) && !isOtherKind(pic.file, kind)) removed.add(pic.file);
	}
	if (!removed.size) return [];
	review.pictures = review.pictures.filter((p, i) => i === 0 || !removed.has(p.file));
	review.visual = review.visual.filter((v, i) => i === 0 || !removed.has(v.image));
	return [...removed];
}

/** Pure: maps part names to elementIds, preferring entries whose image prefix matches the kind. */
export function visualIdsByKind(review: Review, kind: 'main' | 'shared'): Map<string, string[]> {
	const map = new Map<string, string[]>();
	for (const [i, v] of review.visual.entries()) {
		if (i === 0 || isOtherKind(v.image, kind)) continue;
		if (matchesKind(v.image, kind) || !map.has(v.name)) map.set(v.name, v.elementIds ?? []);
	}
	return map;
}

/**
 * Pure: aligns review.pictures and review.visual in 1:1 order with
 * [board, ...stages.main.sections, ...stages.shared.components], pruning orphaned pictures from
 * dropped rows without fabricating missing ones. Returns pruned picture filenames for disk removal.
 */
export function syncReviewPictures(stages: PlanSections, review: Review): string[] {
	if (!review.pictures.length) return [];
	const board = review.pictures[0];
	const nextPictures: DesignPicture[] = [board];
	const nextVisual: Review['visual'] = review.visual[0] ? [review.visual[0]] : [];
	const usedFiles = new Set<string>([board.file]);
	const usedVis = new Set<string>(review.visual[0] ? [review.visual[0].image] : []);

	const keep = (name: string, kind: 'main' | 'shared') => {
		const pic = findPictureFor(review.pictures, name, kind, usedFiles);
		if (!pic) return;
		nextPictures.push(pic);
		usedFiles.add(pic.file);
		const vis = findVisualFor(review.visual, pic.file, name, usedVis);
		if (vis) {
			nextVisual.push(vis);
			usedVis.add(vis.image);
		}
	};

	for (const sec of stages.main.sections) keep(sec.name, 'main');
	for (const comp of stages.shared.components) keep(comp.name, 'shared');

	const removedFiles = review.pictures
		.slice(1)
		.filter((p) => !usedFiles.has(p.file))
		.map((p) => p.file);
	review.pictures = nextPictures;
	review.visual = nextVisual;
	return removedFiles;
}
