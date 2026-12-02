// @harness-uid u_kw7hf3onif
import type {
	BuildPart,
	BuildPartKind,
	PlanPart,
	PublishedPlan,
	TaskBuild
} from './buildTask.types';

const rank: Record<BuildPartKind, number> = { component: 0, section: 1, page: 2 };
const words = (name: string) => name.match(/[A-Za-z0-9]+/g) ?? [];
const pascal = (name: string) =>
	words(name)
		.map((word) => word[0].toUpperCase() + word.slice(1))
		.join('');
const kebab = (name: string) => name.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();

/** Pure: every planned part, leaves first: shared components, then page sections, then the page. */
export function newTaskBuild(
	item: string,
	plan: PublishedPlan,
	target: string,
	coder: Pick<TaskBuild, 'codeModel' | 'intelligence'>,
	exists: (path: string) => boolean
): TaskBuild {
	const pkg = /^(packages\/[^/]+)\//.exec(target)?.[1];
	const root = pkg ? pkg + '/' : '';
	const prefix = plan.name.replace(/Page$/, '');
	const id = (name: string) => `build-${item.toLowerCase()}-${kebab(name)}`;
	const own = plan.main.find((part) => part.name === plan.name);
	const page: PlanPart = own ?? {
		name: plan.name,
		description: `The ${plan.name} page`,
		usedBy: []
	};
	const sections = plan.main.filter((part) => part !== own);
	const kinds = new Map<PlanPart, BuildPartKind>([
		...plan.shared.map((part) => [part, 'component'] as const),
		...sections.map((part) => [part, 'section'] as const),
		[page, 'page']
	]);
	const all = [...kinds.keys()];
	const children = (part: PlanPart) => {
		const named = all.filter((child) => child !== part && child.usedBy.includes(part.name));
		return part === page && !named.length ? sections : named;
	};
	const make = (part: PlanPart): BuildPart => {
		const kind = kinds.get(part)!;
		const component =
			kind === 'page'
				? plan.name
				: kind === 'section'
					? prefix + pascal(part.name)
					: pascal(part.name);
		const folder = kind === 'component' ? 'shared-primitives' : 'planning-collaboration';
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
			task: id(component),
			uses: children(part).map((child) => child.name),
			reused: kind === 'component' && exists(file.target),
			stages: []
		};
	};
	return {
		plan: plan.folder,
		target,
		...coder,
		feature: `build-${item.toLowerCase()}`,
		worker: `build-${item.toLowerCase()}`,
		parts: leavesFirst(all, children)
			.map(make)
			.sort((a, b) => rank[a.kind] - rank[b.kind])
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
