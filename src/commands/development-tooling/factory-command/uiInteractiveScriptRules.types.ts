export interface InteractiveScriptInfo {
	localStates: Set<string>;
	derivedNames: Set<string>;
	localHandlers: Map<string, Set<string>>;
	bindRefs: Set<string>;
	statePropOrigin: Map<string, string>;
	rawStateDeps: Map<string, Set<string>>;
	derivedPropOrigins: Map<string, Set<string>>;
}

export interface SafeInteractiveTemplateNodes {
	calls: Set<object>;
	arrows: Set<object>;
	events: Set<object>;
	assignments: Set<object>;
	binds: Set<object>;
	handlerActionBindings: Map<object, string>;
}
