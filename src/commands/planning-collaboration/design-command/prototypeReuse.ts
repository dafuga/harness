import { z } from 'zod';
import { planSchema, type PrototypeBundle } from './prototypeSchema';

type Plans = PrototypeBundle['plans'];
type Component = Plans[string]['components'][number];

const draftPlanSchema = planSchema.extend({
	components: z.array(planSchema.shape.components.element).max(40),
	reuse: z.array(z.string().min(1)).max(40).optional()
});

export function pagePlanSchema(pool: ReturnType<typeof sharedCandidates>) {
	const names = [...pool.keys()];
	if (!names.length) return planSchema;
	return draftPlanSchema.extend({ reuse: z.array(z.enum(names as [string, ...string[]])).max(40) });
}

function signature(part: Component) {
	const { responsibility, inputs, outputs, errors, reads, writes } = part;
	return JSON.stringify([
		responsibility,
		inputs,
		outputs,
		errors,
		reads,
		writes,
		[...part.sources].sort()
	]);
}

// Older bundles can have conflicting contracts under a single name. Never guess which one wins.
export function sharedCandidates(plans: Plans, current: string) {
	const entries = new Map<string, { pages: string[]; contract: Component }>();
	const conflicts = new Set<string>();
	for (const [page, plan] of Object.entries(plans)) {
		if (page === current) continue;
		for (const part of plan.components) {
			const entry = entries.get(part.name);
			if (!entry) entries.set(part.name, { pages: [page], contract: part });
			else if (signature(entry.contract) !== signature(part)) conflicts.add(part.name);
			else entry.pages.push(page);
		}
	}
	for (const name of conflicts) entries.delete(name);
	return entries;
}

function selectShared(names: string[], pool: ReturnType<typeof sharedCandidates>) {
	const components = new Map<string, Component>();
	for (const name of names) {
		const match = pool.get(name);
		if (!match) throw new Error('Unknown or conflicting shared component: ' + name);
		components.set(name, match.contract);
	}
	return components;
}

export function resolveComponents(
	draft: z.infer<typeof draftPlanSchema>,
	pool: ReturnType<typeof sharedCandidates>
) {
	const components = selectShared(draft.reuse ?? [], pool);
	const roles = new Map([...pool.values()].map(({ contract }) => [signature(contract), contract]));
	for (const part of draft.components) {
		const named = pool.get(part.name)?.contract;
		if (named && signature(named) !== signature(part))
			throw new Error('Conflicting shared contract: ' + part.name);
		const candidate = named ?? roles.get(signature(part)) ?? part;
		const existing = components.get(candidate.name);
		if (existing && signature(existing) !== signature(candidate))
			throw new Error('Duplicate component: ' + candidate.name);
		components.set(candidate.name, candidate);
		roles.set(signature(candidate), candidate);
	}
	return planSchema.parse({
		components: [...components.values()],
		app: draft.app,
		server: draft.server
	});
}
