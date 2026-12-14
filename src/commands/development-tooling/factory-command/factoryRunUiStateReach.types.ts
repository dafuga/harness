import type { z } from 'zod';
import type {
	uiStateReachActionSchema,
	uiStateReachClickSchema,
	uiStateReachSchema
} from './factoryRunUiStateReachSchema';

export type UiStateReachClick = z.infer<typeof uiStateReachClickSchema>;
export type UiStateReachAction = z.infer<typeof uiStateReachActionSchema>;
export type UiStateReach = z.infer<typeof uiStateReachSchema>;

export type NormalizedStateReach = {
	clicks: UiStateReachClick[];
	action?: UiStateReachAction;
	actions: UiStateReachAction[];
	expectedActionCalls?: number;
	expectedPayloadKeys?: string[];
	expectDisabledBefore?: string[];
	expectDisabledAfter?: string[];
	expectValuesAfter?: Array<{ selector: string; value: string }>;
	expectClosedAfter?: string[];
	expectFocusedAfter?: string;
};

export type ReachActionLogEntry = {
	prop: string;
	args: unknown[];
	argTypes?: string[];
};

export type PlanReachInput = {
	kind?: string;
	design?: ReadonlyArray<{ html?: string }>;
	bindings?: ReadonlyArray<{ kind?: string; prop?: string; selector?: string }>;
	states?: ReadonlyArray<Record<string, unknown>>;
};
