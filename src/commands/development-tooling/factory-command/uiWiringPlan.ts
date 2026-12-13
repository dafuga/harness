// @harness-uid u_kw7hf3onif
import { z } from 'zod';
import { inventoryItems } from './uiWiringInventory';
import { resolveOwner } from './uiWiringRegistry';
import { reconcileResponsibilities, responsibilitiesSchema } from './uiWiringResponsibilities';
import { annotatedViewSchema, stateThumbnailSchema } from './uiWiringViews';

export const uiStates = [
	'loading',
	'empty',
	'error',
	'populated',
	'disabled',
	'offline',
	'pending approval'
];
const label = z.string().trim().min(1).max(240);
const identifier = z
	.string()
	.regex(/^[A-Za-z_$][\w$]{0,79}$/)
	.refine((s) => !['constructor', 'prototype', '__proto__'].includes(s));
const component = z
	.string()
	.regex(/^(?:packages\/[\w-]+\/)?src\/(?:[\w-]+\/)*[A-Za-z]\w*\.svelte$/);
const binding = z.object({
	kind: z.enum(['action', 'field']),
	selector: label,
	label,
	component,
	prop: identifier,
	factory: label,
	step: label,
	port: label
});
const state = z.union([
	z.strictObject({ name: label, when: label, shows: label }),
	z.strictObject({ name: label, notApplicable: label })
]);
export const proposal = z.object({
	bindings: z.array(binding).max(500),
	states: z.array(state).max(80),
	responsibilities: responsibilitiesSchema.optional()
});
const sha = z.string().regex(/^[a-f0-9]{64}$/);
const componentSummary = z.strictObject({
	component,
	actions: z.array(z.string()).max(250),
	fields: z.array(z.string()).max(250),
	missingFactories: z.array(label).max(100)
});
export const wiring = z.strictObject({
	version: z.literal(1),
	target: label,
	kind: z.enum(['page', 'component']).optional(),
	mock: z.boolean().optional(),
	model: z.string().trim().min(1).max(160).optional(),
	inventory: z
		.array(z.object({ kind: z.enum(['action', 'field']), selector: label, label }))
		.max(1000),
	bindings: z
		.array(
			binding.extend({
				module: z.string().min(1).max(512),
				moduleSha256: sha.nullable(),
				definitionSha256: sha.nullable()
			})
		)
		.max(500),
	components: z.array(componentSummary).max(200).optional(),
	responsibilities: responsibilitiesSchema.optional(),
	views: z.array(annotatedViewSchema).max(60).optional(),
	stateThumbnails: z.array(stateThumbnailSchema).max(40).optional(),
	states: z.array(state).max(80),
	issues: z.array(z.string()).max(2000)
});
function unique(keys: string[], issues: string[]) {
	const seen = new Set<string>();
	for (const key of keys) {
		if (seen.has(key)) issues.push('Duplicate ' + key);
		seen.add(key);
	}
}
export function coverage(
	items: ReturnType<typeof inventoryItems>,
	data: z.infer<typeof proposal>,
	issues: string[]
) {
	unique(
		data.bindings.map((b) => b.component + ' ' + b.prop),
		issues
	);
	unique(
		data.bindings.map((b) => b.kind + ' ' + b.selector),
		issues
	);
	unique(
		data.states.map((s) => s.name),
		issues
	);
	const uiOnlySelectors = new Set(
		(data.responsibilities?.ownership ?? [])
			.filter((o) => o.category === 'ui-only-formatting' || o.category === 'ui-only-local-control')
			.map((o) => o.selector)
	);
	for (const item of items) {
		if (
			!data.bindings.some((b) => b.kind === item.kind && b.selector === item.selector) &&
			!uiOnlySelectors.has(item.selector)
		)
			issues.push('Unmapped ' + item.kind + ' ' + item.selector + ' (' + item.label + ')');
	}
	for (const name of uiStates)
		if (!data.states.some((s) => s.name === name)) issues.push('Describe or exclude ' + name);
	if (!data.states.some((s) => s.name === 'populated' && 'shows' in s))
		issues.push('Missing populated state');
}
function resolveResponsibilitiesForPlan(opts: {
	target: string;
	items: ReturnType<typeof inventoryItems>;
	bindings: z.infer<typeof wiring>['bindings'];
	data: z.infer<typeof proposal>;
	input: unknown;
	issues: string[];
}) {
	const { target, items, bindings, data, input, issues } = opts;
	const rec = typeof input === 'object' && input ? (input as Record<string, unknown>) : undefined;
	if (rec?.missingProposal) {
		issues.push('Needs review: planner omitted structured responsibility proposal');
		return undefined;
	}
	const kind = rec?.kind === 'component' ? 'component' : 'page';
	return reconcileResponsibilities({
		target,
		kind,
		items,
		bindings,
		states: data.states,
		proposed: data.responsibilities,
		issues
	});
}

export function planUi(root: string, target: string, inventory: unknown, input: unknown) {
	const items = inventoryItems(inventory);
	const parsed = proposal.safeParse(input);
	const issues: string[] = parsed.success
		? []
		: ['Missing or malformed ownership and state declarations'];
	const data = parsed.data ?? { bindings: [], states: [] };
	coverage(items, data, issues);
	const bindings = data.bindings.flatMap((row) => {
		try {
			return [{ ...row, ...resolveOwner(root, row) }];
		} catch {
			issues.push(`Unverified ${row.kind} ${row.label} → ${row.factory} / ${row.step} / ${row.port}`);
			return [];
		}
	});
	const responsibilities = resolveResponsibilitiesForPlan({
		target,
		items,
		bindings,
		data,
		input,
		issues
	});
	return wiring.parse({
		version: 1,
		target,
		inventory: items,
		bindings,
		components: componentMappings({ bindings }),
		...(responsibilities ? { responsibilities } : {}),
		states: data.states,
		issues
	});
}

export function componentMappings(plan: Pick<z.infer<typeof wiring>, 'bindings'>) {
	const map = new Map<
		string,
		{ component: string; actions: string[]; fields: string[]; missingFactories: Set<string> }
	>();
	for (const b of plan.bindings) {
		const row = map.get(b.component) ?? {
			component: b.component,
			actions: [],
			fields: [],
			missingFactories: new Set<string>()
		};
		const entry = `${b.prop} -> ${b.factory}.${b.step}`;
		if (b.kind === 'action') row.actions.push(entry);
		else row.fields.push(entry);
		if (!b.moduleSha256 || !b.definitionSha256) row.missingFactories.add(b.factory);
		map.set(b.component, row);
	}
	return [...map.values()].map((r) => ({
		component: r.component,
		actions: r.actions,
		fields: r.fields,
		missingFactories: [...r.missingFactories]
	}));
}

export function missingFactories(plan: z.infer<typeof wiring>) {
	return [
		...new Set(
			plan.bindings.filter((b) => !b.moduleSha256 || !b.definitionSha256).map((b) => b.factory)
		)
	];
}
