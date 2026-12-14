// @harness-uid u_kw7hf3onif
import type { UiFilterRule } from './uiWiringFilterRules.types';

export type BindingLike = {
	kind: 'action' | 'field' | 'route';
	selector: string;
	label: string;
	component: string;
	prop: string;
	factory: string;
	step: string;
	port: string;
	route?: string;
	apiRequest?: string;
	module?: string;
	moduleSha256?: string | null;
	definitionSha256?: string | null;
};

export type StateLike = {
	name: string;
	when?: string;
	shows?: string;
	notApplicable?: string;
	fixtureProps?: Record<string, Record<string, unknown>>;
	reach?: Record<string, unknown>;
};

export type StateRes = { state: StateLike; changed: boolean };

export type NormalizablePlan = {
	target: string;
	kind?: 'page' | 'component';
	inventory?: Array<{ kind: 'action' | 'field' | 'route'; selector: string; label: string }>;
	bindings: BindingLike[];
	components?: Array<{
		component: string;
		actions: string[];
		fields: string[];
		missingFactories: string[];
	}>;
	design?: Array<{ viewport: string; html: string; css: string }>;
	filterRules?: UiFilterRule[];
	initialFilter?: string;
	states: StateLike[];
	issues: string[];
};
