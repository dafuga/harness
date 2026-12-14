import { z } from 'zod';
import { annotatedViewSchema, stateThumbnailSchema } from './uiWiringViews';
import { designViewportSchema } from './uiWiringDesign.types';
import { componentSlotMapSchema } from './uiWiringSlotMap';

export const uiStates = ['loading', 'empty', 'error', 'populated', 'disabled', 'offline', 'pending approval'];
export const HUB_FEEDBACK_DEFAULT_NOTE = 'Screenshot feedback';
export const feedbackNoteOrDefault = (note?: string | null): string => (note?.trim() ? note.trim() : HUB_FEEDBACK_DEFAULT_NOTE);

const label = z.string().trim().min(1).max(240);
const identifier = z.string().regex(/^[A-Za-z_$][\w$]{0,79}$/).refine((s) => !['constructor', 'prototype', '__proto__'].includes(s));
const component = z.string().regex(/^(?:packages\/[\w-]+\/)?src\/(?:[\w-]+\/)*[A-Za-z]\w*\.svelte$/);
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

export const stateReachAction = z.strictObject({
	prop: identifier,
	outcome: z.enum(['pending', 'resolves', 'rejects']),
	resolveValue: z.json().optional(),
	rejectMessage: label.optional(),
	expectedCalls: z.number().int().min(0).max(20).optional(),
	expectedPayloadKeys: z.array(identifier).max(20).optional(),
	expectedPayloadValues: z.record(identifier, z.json()).optional()
});

export const stateReach = z.strictObject({
	clicks: z
		.array(
			z.strictObject({
				selector: label,
				nth: z.number().int().min(0).max(50).optional(),
				doubleClick: z.boolean().optional(),
				fill: z.string().max(400).optional(),
				press: z.string().min(1).max(32).optional(),
				drag: z
					.strictObject({
						from: z.tuple([z.number(), z.number()]),
						to: z.tuple([z.number(), z.number()])
					})
					.optional()
			})
		)
		.min(1)
		.max(12),
	action: stateReachAction.optional(),
	actions: z.array(stateReachAction).max(10).optional(),
	expectedActionCalls: z.number().int().min(0).max(20).optional(),
	expectedPayloadKeys: z.array(identifier).max(20).optional(),
	expectDisabledBefore: z.array(label).max(12).optional(),
	expectDisabledAfter: z.array(label).max(12).optional(),
	expectValuesAfter: z.array(z.strictObject({ selector: label, value: z.string().max(400) })).max(12).optional(),
	expectClosedAfter: z.array(label).max(12).optional(),
	expectFocusedAfter: label.optional()
});

export const stateSchema = z.union([
	z.strictObject({
		name: label,
		when: label,
		shows: label,
		fixtureProps: z.record(component, z.record(identifier, z.json())).optional(),
		reach: stateReach.optional(),
		sameViewAs: label.optional()
	}),
	z.strictObject({ name: label, notApplicable: label })
]);

export const proposal = z.object({ bindings: z.array(binding).max(500), states: z.array(stateSchema).max(80) });
const sha = z.string().regex(/^[a-f0-9]{64}$/);
const componentSummary = z.strictObject({
	component,
	actions: z.array(z.string()).max(250),
	fields: z.array(z.string()).max(250),
	missingFactories: z.array(label).max(100)
});

const filterRuleSchema = z.strictObject({
	selector: label,
	actionProp: identifier,
	collectionProp: identifier,
	matchField: identifier,
	allowedValues: z.union([
		z.literal('*'),
		z.array(label).min(1).max(40),
		z.strictObject({ notIn: z.array(label).min(1).max(40) })
	]),
	emptyText: label.optional(),
	initial: z.boolean().optional()
});

const contextPropSchema = z.strictObject({
	component,
	prop: identifier,
	reason: label.optional()
});

export const wiring = z.strictObject({
	version: z.literal(1),
	target: label,
	kind: z.enum(['page', 'component']).optional(),
	model: z.string().trim().min(1).max(160).optional(),
	inventory: z.array(z.object({ kind: z.enum(['action', 'field', 'route']), selector: label, label })).max(1000),
	bindings: z.array(binding.extend({ module: z.string().min(1).max(512), moduleSha256: sha.nullable(), definitionSha256: sha.nullable() })).max(500),
	contextProps: z.array(contextPropSchema).max(40).optional(),
	components: z.array(componentSummary).max(200).optional(),
	views: z.array(annotatedViewSchema).max(60).optional(),
	stateThumbnails: z.array(stateThumbnailSchema).max(40).optional(),
	design: z.array(designViewportSchema).max(6).optional(),
	slotMaps: z.array(componentSlotMapSchema).max(40).optional(),
	filterRules: z.array(filterRuleSchema).max(40).optional(),
	initialFilter: identifier.optional(),
	states: z.array(stateSchema).max(80),
	issues: z.array(z.string()).max(2000)
});
