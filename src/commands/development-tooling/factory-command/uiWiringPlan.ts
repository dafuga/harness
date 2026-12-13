// @harness-uid u_kw7hf3onif
import { z } from 'zod';
import { isDestructiveStepMatch } from './uiWiringGuard';
import { inventoryItems } from './uiWiringInventory';
import {
	collectionsCommandIssues,
	correctCollectionBindings,
	correctCollectionInventory,
	isCollectionProp
} from './uiWiringCollections';
import { isDomainProp } from './domainRegistry';
import { collectDomainIssues, resolveDomainBinding } from './domainRegistryPlan';
import { compositionIssues } from './uiWiringComposition';
import { needsInventory } from './uiWiringNeedsCommand';
import { needsPlanAdjustment, wiringTypedIssue } from './uiWiringNeedsTyped';
import { typedCatalogue } from './uiWiringTypedBind';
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
	kind: z.enum(['action', 'field', 'route']),
	selector: label,
	label,
	component,
	prop: identifier,
	factory: label,
	step: label,
	port: label,
	route: label.optional(),
	apiRequest: label.optional()
});
const state = z.union([
	z.strictObject({ name: label, when: label, shows: label }),
	z.strictObject({ name: label, notApplicable: label })
]);
export const proposal = z.object({
	bindings: z.array(binding).max(500),
	states: z.array(state).max(80)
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
	model: z.string().trim().min(1).max(160).optional(),
	inventory: z
		.array(z.object({ kind: z.enum(['action', 'field', 'route']), selector: label, label }))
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
	for (const item of items) {
		if (!data.bindings.some((b) => b.kind === item.kind && b.selector === item.selector))
			issues.push('Unmapped ' + item.kind + ' ' + item.selector + ' (' + item.label + ')');
	}
	for (const name of uiStates)
		if (!data.states.some((s) => s.name === name)) issues.push('Describe or exclude ' + name);
	if (!data.states.some((s) => s.name === 'populated' && 'shows' in s))
		issues.push('Missing populated state');
}
export function planUi(root: string, target: string, inventory: unknown, input: unknown) {
	const items = inventoryItems(inventory);
	const parsed = proposal.safeParse(input);
	const issues: string[] = parsed.success
		? []
		: ['Missing or malformed ownership and state declarations'];
	const data = parsed.data ?? { bindings: [], states: [] };
	const adjustment = needsPlanAdjustment(target, data.bindings);
	const needsRows = adjustment?.rows ?? data.bindings;
	const effective = correctCollectionBindings(target, needsRows);
	if (adjustment) issues.push(...adjustment.issues);
	issues.push(...collectionsCommandIssues(target, needsRows));
	issues.push(...compositionIssues(target, effective));
	coverage(
		adjustment ? needsInventory(effective) : correctCollectionInventory(target, needsRows, items),
		{ ...data, bindings: effective },
		issues
	);
	const typed = typedCatalogue(root);
	if (typed && 'error' in typed) issues.push('Typed Hub API catalogue unresolved: ' + typed.error);
	const catalogue = typed && !('error' in typed) ? typed.catalogue : null;
	const fallbackKeys = new Set<string>();
	const bindings = effective.flatMap((row) => {
		if (
			row.kind !== 'field' &&
			row.factory !== 'route' &&
			isDestructiveStepMatch(`${row.label} ${row.selector} ${row.prop}`, `${row.step} ${row.port}`)
		) {
			issues.push(
				`Destructive step ${row.factory}.${row.step} cannot bind to non-destructive element ${row.label}`
			);
			return [];
		}
		if (
			typed &&
			'error' in typed &&
			(row.kind !== 'route' || (row.apiRequest && row.apiRequest !== 'local only'))
		)
			return [];
		try {
			const { row: chosen, owner, fallbackPreserved } = resolveDomainBinding(
				root,
				target,
				row,
				catalogue
			);
			if (fallbackPreserved) fallbackKeys.add(`${chosen.factory}/${chosen.step}`);
			const resolved = [{ ...chosen, ...owner }];
			if (!catalogue) return resolved;
			const issue = wiringTypedIssue(
				root,
				catalogue,
				chosen,
				adjustment !== null || isCollectionProp(target, chosen.prop) || isDomainProp(target, chosen.prop)
			);
			if (issue) {
				issues.push(issue);
				return [];
			}
			return resolved;
		} catch {
			issues.push(
				'Unverified ' +
					row.kind +
					' ' +
					row.label +
					' → ' +
					row.factory +
					' / ' +
					row.step +
					' / ' +
					row.port
			);
			return [];
		}
	});
	issues.push(...collectDomainIssues(target, bindings, fallbackKeys));
	return wiring.parse({
		version: 1,
		target,
		inventory: items,
		bindings,
		components: componentMappings({ bindings }),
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
		const entry =
			b.kind === 'route'
				? `${b.prop} -> route ${b.route ?? b.step}${b.factory !== 'route' ? ` -> ${b.factory}.${b.step}` : ''}`
				: `${b.prop} -> ${b.factory}.${b.step}`;
		if (b.kind === 'field') row.fields.push(entry);
		else row.actions.push(entry);
		if (b.factory !== 'route' && (!b.moduleSha256 || !b.definitionSha256))
			row.missingFactories.add(b.factory);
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
			plan.bindings
				.filter((b) => b.factory !== 'route' && (!b.moduleSha256 || !b.definitionSha256))
				.map((b) => b.factory)
		)
	];
}
