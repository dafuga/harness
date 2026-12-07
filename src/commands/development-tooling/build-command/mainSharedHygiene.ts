// @harness-uid u_kw7hf3onif
import type { CheckInput } from './checkDesignPlan.types';
import type { Elements } from './designCropCandidates.types';
import type { KeptMain, MainSharedCleanup, OwnerRep, SharedRef } from './mainSharedHygiene.types';
import { heldElements } from './oversizedParts';
import { findSegmentedControlTrack } from './segmentedControlRole';
import { syncReviewPictures, visualIdsByKind } from './syncPlanPictures';
import type { PlanSections, Review } from './splitPlanParts.types';

export type { MainSharedCleanup } from './mainSharedHygiene.types';

const reusableControlLabel = /\breusable\s+control\b/i;
const leadingReusableLabel = /^\s*reusable\s+control[\s,.:;-]*/i;
const wrapperFrameName = /\b(card|frame|panel|box|surface|container|wrapper)\b/i;
const isWrapperFrame = (name: string) =>
	wrapperFrameName.test(name.replace(/([a-z])([A-Z])/g, '$1 $2'));

function freeSharedFile(pictures: Review['pictures']): string {
	const taken = new Set(pictures.map((p) => p.file));
	let n = 0;
	while (taken.has(`shared-${n}.png`)) n++;
	return `shared-${n}.png`;
}

const cleanReusableDescription = (text: string) => {
	const cleaned = text.replace(leadingReusableLabel, '').trim();
	return cleaned ? cleaned[0].toUpperCase() + cleaned.slice(1) : text.trim();
};

function sameIds(mainIds: string[], sharedIds: string[]): boolean {
	if (!sharedIds.length) return false;
	if (mainIds.length === 1 && sharedIds.includes(mainIds[0])) return true;
	const set = new Set(sharedIds);
	return mainIds.length === sharedIds.length && mainIds.every((id) => set.has(id));
}

function insideShared(elements: Elements, mainIds: string[], sharedIds: string[]): boolean {
	const sharedHeld = new Set(heldElements(elements, sharedIds).map((e) => e.id));
	return sharedIds.length > 0 && mainIds.every((id) => sharedHeld.has(id));
}

function findMatchingShared(
	elements: Elements,
	sec: { name: string; ids: string[]; description?: string },
	shared: SharedRef[]
): SharedRef | undefined {
	if (!sec.ids.length) return undefined;
	const isReusableMain = reusableControlLabel.test(sec.description ?? '');
	return shared.find((part) => {
		if (sameIds(sec.ids, part.ids)) {
			return isReusableMain || !isWrapperFrame(part.name) || !part.usedBy?.includes(sec.name);
		}
		return !isWrapperFrame(part.name) && insideShared(elements, sec.ids, part.ids);
	});
}

function enclosingMainFor(
	elements: Elements,
	ids: string[],
	kept: KeptMain[],
	pageName: string
): string {
	if (!ids.length) return pageName;
	const size = heldElements(elements, ids).length;
	return (
		kept.find((c) => c.held.size > size && ids.every((id) => c.held.has(id)))?.name ?? pageName
	);
}

function replaceOwners(owners: string[], name: string, reps: Map<string, OwnerRep>): string[] {
	const next = owners.map((o) => {
		const rep = reps.get(o);
		if (!rep) return o;
		return name === rep.matchName ? rep.forMatch : rep.fallback;
	});
	return [...new Set(next.filter((u) => u && u !== name))];
}

function remapUsedBy(stages: PlanSections, replacements: Map<string, OwnerRep>) {
	for (const part of stages.shared.components) {
		part.usedBy = replaceOwners(part.usedBy, part.name, replacements);
		for (const variant of [...(part.sizeVariants ?? []), ...(part.styleVariants ?? [])]) {
			variant.usedBy = replaceOwners(variant.usedBy, part.name, replacements);
		}
	}
}

function classifyMainSections(
	elements: Elements,
	stages: PlanSections,
	vis: Map<string, string[]>,
	sharedRefs: SharedRef[]
) {
	const duplicates = new Map<string, string>();
	const toPromote = new Set<string>();
	for (const sec of stages.main.sections) {
		const ids = vis.get(sec.name) ?? [];
		const dup = findMatchingShared(
			elements,
			{ name: sec.name, ids, description: sec.description },
			sharedRefs
		);
		if (dup) duplicates.set(sec.name, dup.name);
		else if (reusableControlLabel.test(sec.description) || findSegmentedControlTrack(elements, ids))
			toPromote.add(sec.name);
	}
	return { duplicates, toPromote };
}

function promoteMainSection(
	sec: { name: string; description: string },
	owner: string,
	stages: PlanSections,
	review: Review
): { from: string; to: string } | undefined {
	const pic =
		review.pictures.find((p, i) => i > 0 && p.name === sec.name && p.file.startsWith('main-')) ??
		review.pictures.find((p, i) => i > 0 && p.name === sec.name && !p.file.startsWith('shared-'));
	const v = pic && review.visual.find((item, i) => i > 0 && item.image === pic.file);
	let renamed: { from: string; to: string } | undefined;
	if (pic && v) {
		const nextFile = freeSharedFile(review.pictures);
		renamed = { from: pic.file, to: nextFile };
		pic.file = nextFile;
		v.image = nextFile;
	}
	if (!stages.shared.components.some((c) => c.name === sec.name))
		stages.shared.components.push({
			name: sec.name,
			description: cleanReusableDescription(sec.description),
			usedBy: [owner],
			decision: 'new',
			library: ''
		});
	return renamed;
}

function soleWrapperOwner(
	part: PlanSections['shared']['components'][number],
	mainNames: Set<string>
): string | undefined {
	if (!isWrapperFrame(part.name)) return undefined;
	const variants = [...(part.sizeVariants ?? []), ...(part.styleVariants ?? [])];
	const owners = [...new Set([...part.usedBy, ...variants.flatMap((v) => v.usedBy)])];
	return owners.length === 1 && mainNames.has(owners[0]) ? owners[0] : undefined;
}

function dropSingleUseWrappers(
	stages: PlanSections,
	mainVis: Map<string, string[]>,
	sharedVis: Map<string, string[]>
): boolean {
	const mainNames = new Set(stages.main.sections.map((s) => s.name));
	const dropped = new Map<string, OwnerRep>();
	for (const part of stages.shared.components) {
		const owner = soleWrapperOwner(part, mainNames);
		if (owner && sameIds(mainVis.get(owner) ?? [], sharedVis.get(part.name) ?? []))
			dropped.set(part.name, { forMatch: owner, matchName: part.name, fallback: owner });
	}
	if (!dropped.size) return false;
	stages.shared.components = stages.shared.components.filter((c) => !dropped.has(c.name));
	remapUsedBy(stages, dropped);
	return true;
}

/**
 * Pure: enforces main vs shared separation. Drops main sections that duplicate a shared component,
 * drops single-use shared wrapper frames duplicating their sole main section, and promotes
 * remaining "Reusable control"-labeled main sections into shared components.
 */
export function separateMainAndSharedParts(
	elements: Elements,
	stages: PlanSections,
	review: Review,
	pageName: string
): MainSharedCleanup {
	const mainVis = visualIdsByKind(review, 'main');
	const sharedVis = visualIdsByKind(review, 'shared');
	const sharedRefs = stages.shared.components.map((c) => ({
		name: c.name,
		ids: sharedVis.get(c.name) ?? [],
		usedBy: c.usedBy
	}));
	const { duplicates, toPromote } = classifyMainSections(elements, stages, mainVis, sharedRefs);
	let renameFiles: { from: string; to: string }[] = [];
	if (duplicates.size || toPromote.size) {
		const keptMains: KeptMain[] = stages.main.sections
			.filter((s) => !duplicates.has(s.name) && !toPromote.has(s.name))
			.map((s) => ({
				name: s.name,
				held: new Set(heldElements(elements, mainVis.get(s.name) ?? []).map((e) => e.id))
			}))
			.sort((a, b) => a.held.size - b.held.size);
		const findOwner = (secName: string) =>
			enclosingMainFor(elements, mainVis.get(secName) ?? [], keptMains, pageName);
		const replacements = new Map<string, OwnerRep>(
			[...duplicates].map(([s, m]) => [s, { forMatch: findOwner(s), matchName: m, fallback: m }])
		);
		renameFiles = stages.main.sections
			.filter((s) => toPromote.has(s.name))
			.map((s) => promoteMainSection(s, findOwner(s.name), stages, review))
			.filter((mv): mv is { from: string; to: string } => Boolean(mv));
		stages.main.sections = stages.main.sections.filter(
			(s) => !duplicates.has(s.name) && !toPromote.has(s.name)
		);
		remapUsedBy(stages, replacements);
	}
	const droppedWrappers = dropSingleUseWrappers(stages, mainVis, sharedVis);
	if (!duplicates.size && !toPromote.size && !droppedWrappers)
		return { removeFiles: [], renameFiles: [] };
	return { removeFiles: syncReviewPictures(stages, review), renameFiles };
}

/** Pure: self-check fault when a main page section is labeled as a reusable control or duplicates a shared part. */
export function mainSharedOverlapFault(
	plan: CheckInput,
	elements: Elements,
	vis: Map<string, string[]>
): string | undefined {
	const sharedRefs: SharedRef[] = plan.shared.map((s) => ({
		name: s.name ?? s.image,
		ids: vis.get(s.image) ?? [],
		usedBy: s.usedBy
	}));
	for (const sec of plan.main.slice(1)) {
		const secName = sec.name ?? sec.image;
		const ids = vis.get(sec.image) ?? [];
		if (reusableControlLabel.test(sec.description ?? ''))
			return `Main page section "${secName}" is labeled as a reusable control: a part is either page-specific or shared, never both.`;
		if (findSegmentedControlTrack(elements, ids))
			return `Main page section "${secName}" is a segmented control: plan it once as a shared segmented control, not a page part or split with an option chip.`;
		const dup = findMatchingShared(
			elements,
			{ name: secName, ids, description: sec.description },
			sharedRefs
		);
		if (dup)
			return `Main page section "${secName}" duplicates shared component "${dup.name}": a part is either page-specific or shared, never both.`;
	}
	return undefined;
}
