// @harness-uid u_kw7hf3onif
import type {
	BuildCoder,
	BuildPart,
	BuildPartKind,
	PlanPart,
	PublishedPlan,
	TaskBuild
} from './buildTask.types';
import type { Place } from './buildTaskOrder.types';

const rank: Record<BuildPartKind, number> = { layout: 0, component: 1, section: 2, page: 3 };
const words = (name: string) => name.match(/[A-Za-z0-9]+/g) ?? [];
const pascal = (name: string) =>
	words(name)
		.map((word) => word[0].toUpperCase() + word.slice(1))
		.join('');
const kebab = (name: string) => name.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();

/** Pure: every planned part, leaves first: layout components, shared components, sections, then the page. */
export function newTaskBuild(
	item: string,
	plan: PublishedPlan,
	target: string,
	coder: BuildCoder
): TaskBuild {
	const { exists, ...model } = coder;
	const own = plan.main.find((part) => part.name === plan.name);
	const page: PlanPart = own ?? {
		name: plan.name,
		description: `The ${plan.name} page`,
		usedBy: []
	};
	const sections = plan.main.filter((part) => part !== own);
	const layouts = plan.layout ?? [];
	const kinds = new Map<PlanPart, BuildPartKind>([
		...layouts.map((part) => [part, 'layout'] as const),
		...plan.shared.map((part) => [part, part.kind === 'layout' ? 'layout' : 'component'] as const),
		...sections.map((part) => [part, 'section'] as const),
		[page, 'page']
	]);
	const all = [...kinds.keys()];
	const children = (part: PlanPart) => {
		const named = all.filter((child) => child !== part && child.usedBy.includes(part.name));
		return part === page && !named.length ? sections : named;
	};
	const place = { item, plan, target, exists };
	return {
		plan: plan.folder,
		target,
		...model,
		feature: `build-${item.toLowerCase()}`,
		worker: `build-${item.toLowerCase()}`,
		parts: leavesFirst(all, children)
			.map((part) => buildPart(place, part, kinds.get(part)!, children(part)))
			.sort((a, b) => rank[a.kind] - rank[b.kind])
	};
}

function componentName(plan: PublishedPlan, part: PlanPart, kind: BuildPartKind) {
	if (kind === 'page') return plan.name;
	if (kind === 'layout') return part.id ?? pascal(part.name);
	if (kind === 'component') return pascal(part.name);
	return plan.name.replace(/Page$/, '') + pascal(part.name);
}

/** Layout and shared components go to shared-primitives, sections beside the feature, the page to its route. */
function buildPart(place: Place, part: PlanPart, kind: BuildPartKind, uses: PlanPart[]): BuildPart {
	const { item, plan, target } = place;
	const pkg = /^(packages\/[^/]+)\//.exec(target)?.[1];
	const root = pkg ? pkg + '/' : '';
	const component = componentName(plan, part, kind);
	const sharedKind = kind === 'layout' || kind === 'component';
	const folder = sharedKind ? 'shared-primitives' : 'planning-collaboration';
	const file =
		kind === 'page'
			? { target, test: `${root}test/routes/${kebab(plan.name)}.test.ts` }
			: {
					target: `${root}src/components/${folder}/${component}.svelte`,
					test: `${root}test/components/${folder}/${kebab(component)}.test.ts`
				};
	return {
		name: part.name,
		kind,
		component,
		description: part.description,
		image: part.image,
		decision: part.decision,
		...file,
		task: `build-${item.toLowerCase()}-${kebab(component)}`,
		uses: uses.map((child) => child.name),
		reused: sharedKind && place.exists(file.target),
		stages: []
	};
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
