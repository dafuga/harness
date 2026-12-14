import type { z } from 'zod';
import type { wiring } from './uiWiringPlan';
import type { InteractiveScriptInfo } from './uiInteractiveScriptRules';

export type UiWiringPlan = z.infer<typeof wiring>;

export type EachAliasBinding = { root: string; path: string[] };

export type ShellNavConstInfo = { hrefs: string[]; hasSafeSvgIcons: boolean };

export type DeclaredScriptInfo = {
	props: Set<string>;
	imported: Map<string, string>;
	defaulted: Set<string>;
	localStates: Set<string>;
	formatHelpers: Set<string>;
	interactiveInfo: InteractiveScriptInfo;
	shellNavConsts: Map<string, ShellNavConstInfo>;
	shellHelpers: Set<string>;
	shellDerivedNames: Set<string>;
	shellPathnameUsed: boolean;
	scriptIssues: string[];
};

export type SafeActionSets = {
	calls: Set<object>;
	arrows: Set<object>;
	events: Set<object>;
	forwardedActions?: Set<string>;
};

export type ControlsContext = {
	routes: Map<string, string[]>;
	plannedRouteHrefs: ReadonlySet<string>;
	shell: boolean;
	taskLink: boolean;
	dynamicRoute?: string;
	safeEvents: Set<object>;
	safeBinds?: ReadonlySet<object>;
	handlerActionBindings?: ReadonlyMap<object, string>;
	expectedFields: ReadonlySet<string>;
	expectedActions?: ReadonlySet<string>;
	interactiveLocalActions?: boolean;
	eachAliases?: ReadonlyMap<string, EachAliasBinding>;
	statePropOrigin?: ReadonlyMap<string, string>;
	derivedPropOrigins?: ReadonlyMap<string, ReadonlySet<string>>;
	parentPassedProps?: ReadonlySet<string>;
	parentPassedHrefs?: ReadonlySet<string>;
	allPlanRouteHrefs?: ReadonlySet<string>;
	shellNavHrefs?: readonly string[];
	hasLinkSegments?: boolean;
	source?: string;
	dynamicRouteHint?: string;
	actionShapes?: Map<string, string>;
	componentHrefProps?: ReadonlySet<string>;
	safeGuardedHrefAnchors?: ReadonlySet<object>;
};

export type SourceBindingsContext = {
	path: string;
	plan: UiWiringPlan;
	pinnedProps?: ReadonlySet<string>;
	catalogPinnedProps?: ReadonlyMap<string, ReadonlySet<string>>;
	parentPassedProps?: ReadonlySet<string>;
	parentPassedHrefs?: ReadonlySet<string>;
	descendantPaths?: ReadonlySet<string>;
	companionCss?: string;
	lockedChildSources?: ReadonlyMap<string, string>;
};

export type ParentPassedInfo = {
	parentPassedByChild: Map<string, Set<string>>;
	parentPassedHrefsByChild: Map<string, Set<string>>;
	parentHasDynamicHrefByChild: Set<string>;
	descendantsByFile: Map<string, Set<string>>;
};
