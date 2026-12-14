export type UiFilterAllowedValues =
	| '*'
	| readonly string[]
	| { readonly notIn: readonly string[] };

export type UiFilterRule = {
	selector: string;
	actionProp: string;
	collectionProp: string;
	matchField: string;
	allowedValues: UiFilterAllowedValues;
	emptyText?: string;
	initial?: boolean;
};

export type PlanBindingLike = {
	kind?: string;
	selector?: string;
	component?: string;
	prop?: string;
	factory?: string;
	step?: string;
};

export type PlanStateLike = {
	name?: string;
	shows?: string;
	notApplicable?: string;
	fixtureProps?: Record<string, Record<string, unknown>>;
};

export type FilterablePlanLike = {
	target?: string;
	bindings?: readonly PlanBindingLike[];
	states?: readonly PlanStateLike[];
	filterRules?: readonly UiFilterRule[];
};
