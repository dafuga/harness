export interface BrowserTarget {
	role?: string;
	name?: string;
	selector?: string;
	text?: string;
	within?: { role?: string; name?: string; selector?: string };
	nth?: number;
}

export interface BrowserRouteMock {
	method?: string;
	urlPattern: string;
	status?: number;
	body?: unknown;
	neverResolve?: boolean;
}

export type BrowserAction =
	| {
			kind: 'click';
			target: BrowserTarget;
			modifiers?: Array<'Control' | 'Meta' | 'Shift' | 'Alt'>;
	  }
	| { kind: 'selectOption'; target: BrowserTarget; value?: string; label?: string }
	| { kind: 'fill'; target: BrowserTarget; value: string }
	| { kind: 'press'; key: string; target?: BrowserTarget }
	| { kind: 'setProp'; path: string; value: unknown }
	| { kind: 'setDomProp'; target: BrowserTarget; name: string; value: unknown }
	| { kind: 'dispatchEvent'; target: BrowserTarget; event: string }
	| { kind: 'historyBack' };

export type BrowserCheck =
	| { kind: 'count'; target: BrowserTarget; equals: number }
	| { kind: 'visible'; target: BrowserTarget; equals: boolean }
	| { kind: 'text'; target: BrowserTarget; equals?: string }
	| { kind: 'textStartsWith'; target: BrowserTarget; equals: string }
	| { kind: 'textContains'; target: BrowserTarget; equals: string }
	| { kind: 'value'; target: BrowserTarget; equals: string }
	| { kind: 'attr'; target: BrowserTarget; name: string; equals: string | null }
	| { kind: 'hasAttr'; target: BrowserTarget; name: string; equals: boolean }
	| { kind: 'bound'; name: string; equals: unknown }
	| { kind: 'callCount'; name: string; equals: number }
	| { kind: 'calledWith'; name: string; index?: number; equals: unknown[] }
	| { kind: 'lastCallFirstArgument'; name: string; equals: unknown }
	| { kind: 'activeElementName'; equals: string }
	| { kind: 'location'; field: 'pathname' | 'pathnameAndSearch'; equals: string }
	| { kind: 'historyDelta'; equals: number };

export interface BrowserRowSpec {
	pkgDir: string;
	componentFile: string;
	props?: Record<string, unknown>;
	callbacks?: string[];
	returns?: Record<string, unknown>;
	resolves?: Record<string, unknown>;
	rejects?: Record<string, string>;
	/** Function props that return a promise which never settles. */
	pending?: string[];
	/** Module files replaced for this mount; validated by standInSchema.ts. */
	modules?: unknown;
	snippets?: Record<string, string>;
	bindings?: string[];
	path?: string;
	routes?: BrowserRouteMock[];
	renderOnly?: boolean;
	actions?: BrowserAction[];
	checks: BrowserCheck[];
}
