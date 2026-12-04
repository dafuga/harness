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
		.map((part) => buildPart(place, part, kinds.get(part)!, children(part)))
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

/**
 * Shared components go to shared-primitives, layout parts to the shared layout folder, sections
 * beside the feature, the page to its route. A layout part that is already in the tree stands
 * where it is and is not built again.
 */
function buildPart(place: Place, part: PlanPart, kind: BuildPartKind, uses: PlanPart[]): BuildPart {
	const { item, plan, target } = place;
	const pkg = /^(packages\/[^/]+)\//.exec(target)?.[1];
	const root = pkg ? pkg + '/' : '';
	const component = componentName(plan, part, kind);
	const shared = kind === 'component' ? 'shared-primitives' : layoutFolder;
	const folder = kind === 'section' ? 'planning-collaboration' : shared;
	const file =
		kind === 'page'
			? { target, test: `${root}test/routes/${kebab(plan.name)}.test.ts` }
			: {
					target: `${root}src/components/${folder}/${component}.svelte`,
					test: `${root}test/components/${folder}/${kebab(component)}.test.ts`
				};
	const built: BuildPart = {
		name: part.name,
		kind,
		component,
		description: part.description,
		image: part.image,
		decision: part.decision,
		...file,
		task: `build-${item.toLowerCase()}-${kebab(component)}`,
		uses: uses.map((child) => child.name),
		reused: (kind === 'component' || kind === 'section') && place.exists(file.target),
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
