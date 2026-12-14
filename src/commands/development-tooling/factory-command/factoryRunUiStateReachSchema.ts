import { z } from 'zod';
import type {
	NormalizedStateReach,
	UiStateReach,
	UiStateReachAction,
	UiStateReachClick
} from './factoryRunUiStateReach.types';

const nonEmpty = z.string().refine((v) => v.trim().length > 0);

export const uiStateReachClickSchema = z.strictObject({
	selector: nonEmpty,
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
});

export const uiStateReachValueCheckSchema = z.strictObject({
	selector: nonEmpty,
	value: z.string().max(400)
});

export const uiStateReachActionSchema = z.strictObject({
	prop: nonEmpty,
	outcome: z.enum(['pending', 'resolves', 'rejects']),
	resolveValue: z.json().optional(),
	rejectMessage: nonEmpty.optional(),
	expectedCalls: z.number().int().min(0).max(20).optional(),
	expectedPayloadKeys: z.array(nonEmpty).max(20).optional(),
	expectedPayloadValues: z.record(nonEmpty, z.json()).optional()
});

export const plannerStateReachSchema = z.strictObject({
	steps: z.array(z.strictObject({ click: nonEmpty })).min(1).max(12),
	stub: z
		.strictObject({
			action: nonEmpty,
			outcome: z.enum(['pending', 'resolve', 'reject']),
			error: nonEmpty.optional()
		})
		.optional()
});

export const uiStateReachSchema = z.union([
	plannerStateReachSchema,
	z.strictObject({
		clicks: z.array(uiStateReachClickSchema).max(12),
		action: uiStateReachActionSchema.optional(),
		actions: z.array(uiStateReachActionSchema).max(10).optional(),
		expectedActionCalls: z.number().int().min(0).max(10).optional(),
		expectedPayloadKeys: z.array(nonEmpty).max(10).optional(),
		expectDisabledBefore: z.array(nonEmpty).max(10).optional(),
		expectDisabledAfter: z.array(nonEmpty).max(10).optional(),
		expectValuesAfter: z.array(uiStateReachValueCheckSchema).max(10).optional(),
		expectClosedAfter: z.array(nonEmpty).max(10).optional(),
		expectFocusedAfter: nonEmpty.optional()
	})
]);

export function failReach(reason: string): never {
	throw Object.assign(new Error(reason), { code: 'PART_REVIEW_FAILED', stage: 'render' });
}

export function canonicalReachValue(value: unknown): string {
	if (value === null || typeof value !== 'object') return JSON.stringify(value);
	if (Array.isArray(value)) return `[${value.map(canonicalReachValue).join(',')}]`;
	const keys = Object.keys(value as Record<string, unknown>).sort();
	return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalReachValue((value as Record<string, unknown>)[k])}`).join(',')}}`;
}

function normalizePlannerReach(
	reach: z.infer<typeof plannerStateReachSchema>
): NormalizedStateReach {
	const hasStub = Boolean(reach.stub);
	const clicks: UiStateReachClick[] = reach.steps.map((s, idx) => ({
		selector: s.click,
		...(hasStub && idx === reach.steps.length - 1 ? { doubleClick: true } : {})
	}));
	const stubOutcome = reach.stub?.outcome;
	const mappedOutcome =
		stubOutcome === 'resolve' ? 'resolves' : stubOutcome === 'reject' ? 'rejects' : 'pending';
	const action: UiStateReachAction | undefined = reach.stub
		? {
				prop: reach.stub.action,
				outcome: mappedOutcome,
				...(reach.stub.error ? { rejectMessage: reach.stub.error } : {})
			}
		: undefined;
	const expectedPayloadKeys =
		action?.prop === 'submitAnswer' ? ['itemId', 'option'] : undefined;
	return {
		clicks,
		...(action ? { action } : {}),
		actions: action ? [action] : [],
		expectedActionCalls: hasStub ? 1 : 0,
		...(expectedPayloadKeys ? { expectedPayloadKeys } : {})
	};
}

export function normalizeStateReach(reach: UiStateReach): NormalizedStateReach {
	if ('steps' in reach) return normalizePlannerReach(reach);
	const actions: UiStateReachAction[] = reach.actions?.length
		? [...reach.actions]
		: reach.action
			? [reach.action]
			: [];
	const defaultCalls =
		reach.expectedActionCalls !== undefined
			? reach.expectedActionCalls
			: !reach.actions?.length && reach.action
				? 1
				: undefined;
	return {
		clicks: reach.clicks,
		...(reach.action ? { action: reach.action } : {}),
		actions,
		...(defaultCalls !== undefined ? { expectedActionCalls: defaultCalls } : {}),
		...(reach.expectedPayloadKeys ? { expectedPayloadKeys: reach.expectedPayloadKeys } : {}),
		...(reach.expectDisabledBefore ? { expectDisabledBefore: reach.expectDisabledBefore } : {}),
		...(reach.expectDisabledAfter ? { expectDisabledAfter: reach.expectDisabledAfter } : {}),
		...(reach.expectValuesAfter ? { expectValuesAfter: reach.expectValuesAfter } : {}),
		...(reach.expectClosedAfter ? { expectClosedAfter: reach.expectClosedAfter } : {}),
		...(reach.expectFocusedAfter ? { expectFocusedAfter: reach.expectFocusedAfter } : {})
	};
}
