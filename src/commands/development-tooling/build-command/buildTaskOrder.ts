// @harness-uid u_kw7hf3onif
import { changedParts } from './buildChangeParts';
import { rowsOnParts } from './buildChangeRows';
import {
	droppedParts,
	isLayoutPart,
	layoutFolder,
	layoutPart,
	withLayoutParts
} from './buildLayoutPlan';
import { selectedParts } from './buildTaskSelect';
import type {
	BuildCoder,
	BuildPart,
	BuildPartKind,
	BuildPlace as Place,
	PlanPart,
	PublishedPlan,
	TaskBuild
} from './buildTask.types';

const rank: Record<BuildPartKind, number> = { layout: 0, component: 1, section: 2, page: 3 };
const words = (name: string) => name.match(/[A-Za-z0-9]+/g) ?? [];
const pascal = (name: string) =>
	words(name)
		.map((word) => word[0].toUpperCase() + word.slice(1))
		.join('');
const kebab = (name: string) => name.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();

/**
 * Pure: every planned part, leaves first: shared layout parts, then shared components, then page
 * sections, then the page.
 */
export function newTaskBuild(
	item: string,
	saved: PublishedPlan,
	target: string,
	coder: BuildCoder
): TaskBuild {
	const { exists, blob, testsOf, parts: selection, ...model } = coder;
	const plan = rowsOnParts(withLayoutParts(saved));
	const own = plan.main.find((part) => part.name === plan.name);
	const page: PlanPart = own ?? {
		name: plan.name,
		description: `The ${plan.name} page`,
		usedBy: []
	};
	const sections = plan.main.filter((part) => part !== own);
	const kinds = new Map<PlanPart, BuildPartKind>([
		...plan.shared.map((part) => [part, isLayoutPart(part) ? 'layout' : 'component'] as const),
		...sections.map((part) => [part, 'section'] as const),
		[page, 'page']
	]);
	const all = [...kinds.keys()];
	const children = (part: PlanPart) => {
		const named = all.filter((child) => child !== part && child.usedBy.includes(part.name));
		return part === page && !named.length ? sections : named;
	};
	const place = { item, plan, target, exists };
	const ordered = leavesFirst(all, children)
		.map((part) => buildPart(place, part, kinds.get(part)!, directChildren(part, children)))
		.sort((a, b) => rank[a.kind] - rank[b.kind]);
	const parts = changedParts(plan, ordered, { exists, blob, testsOf });
	const selected = selectedParts(parts, selection);
	const pkg = /^(packages\/[^/]+)\//.exec(target)?.[1];
	const dropped = droppedParts(plan, `${pkg ? pkg + '/' : ''}src/components/${layoutFolder}`);
	return {
		plan: plan.folder,
		target,
		...model,
		...(selected ? { selected } : {}),
		...(dropped.length ? { dropped } : {}),
		feature: `build-${item.toLowerCase()}`,
		worker: `build-${item.toLowerCase()}`,
		parts
	};
}

function componentName(plan: PublishedPlan, part: PlanPart, kind: BuildPartKind) {
	if (kind === 'page') return plan.name;
	// A variant of a shared unit is built under its own name, beside the unit it leaves alone.
	// A layout part is the one component of its id, whatever a page's plan calls it.
	if (kind === 'layout') return part.id ?? pascal(part.name);
	if (kind === 'component') return pascal(part.variant ?? part.name);
	return plan.name.replace(/Page$/, '') + pascal(part.name);
}

/** The mark a plan gave a part against the shared-component list, when it names a component. */
function listedMark(part: PlanPart) {
	if (!part.registry || part.registry.mark === 'page-specific') return undefined;
	const { part: named, ...mark } = part.registry;
	return (void named, mark);
}

/** Where a part's file and test stand; a listed component stands where the list says it is. */
function partFiles(place: Place, kind: BuildPartKind, component: string, listed?: string) {
	const { plan, target } = place;
	const pkg = /^(packages\/[^/]+)\//.exec(target)?.[1];
	const root = pkg ? pkg + '/' : '';
	if (kind === 'page') return { target, test: `${root}test/routes/${kebab(plan.name)}.test.ts` };
	const shared = kind === 'component' ? 'shared-primitives' : layoutFolder;
	const folder = kind === 'section' ? 'planning-collaboration' : shared;
	return {
		target: listed ?? `${root}src/components/${folder}/${component}.svelte`,
		test: `${root}test/components/${folder}/${kebab(component)}.test.ts`
	};
}

/**
 * Shared components go to shared-primitives, layout parts to the shared layout folder, sections
 * beside the feature, the page to its route. A layout part that is already in the tree stands
 * where it is and is not built again. A part the plan marked against the shared-component list
 * is the component its mark names.
 */
function buildPart(place: Place, part: PlanPart, kind: BuildPartKind, uses: PlanPart[]): BuildPart {
	const mark = listedMark(part);
	const component = mark?.component ?? componentName(place.plan, part, kind);
	const file = partFiles(place, kind, component, mark?.target);
	const built: BuildPart = {
		name: part.name,
		kind,
		component,
		description: part.description,
		image: part.image,
		decision: part.decision,
		...file,
		task: `build-${place.item.toLowerCase()}-${kebab(component)}`,
		uses: uses.map((child) => child.name),
		// Plans marked against the shared-component list settle reuse via followPlan + settleExisting.
		reused: kind === 'component' && !mark && place.exists(file.target),
		...(mark ? { registry: mark } : {}),
		stages: []
	};
	return layoutPart(built, part, place.exists);
}

/** Depth-first post-order: a part follows everything it composes; a cycle is cut where it closes. */
function leavesFirst(parts: PlanPart[], children: (part: PlanPart) => PlanPart[]) {
	const order: PlanPart[] = [];
	const seen = new Set<PlanPart>();
	const visit = (part: PlanPart) => {
		if (seen.has(part)) return;
		seen.add(part);
		children(part).forEach(visit);
		order.push(part);
	};
	parts.forEach(visit);
	return order;
}

/**
 * Direct children excluding parts already composed transitively through another child: e.g. a
 * section composing ReminderList must not also be required to directly import ReminderRow.
 */
function directChildren(part: PlanPart, children: (part: PlanPart) => PlanPart[]) {
	const direct = children(part);
	const nested = new Set(direct.flatMap((child) => leavesFirst([child], children).slice(0, -1)));
	return direct.filter((child) => !nested.has(child));
}
