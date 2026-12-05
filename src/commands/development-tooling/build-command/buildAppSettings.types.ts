// @harness-uid u_kw7hf3onif
/** A header drawn on one artboard that the layout detector takes as that page's page header. */
export interface PageHeaderRule {
	/** The artboard, from the repository root, as a plan names it. */
	artboard: string;
	/** The header element inside main, as `tag.class`. */
	element: string;
}

/** The app a build writes into, as `harness.build.json` names it under `app`. */
export interface BuildAppSettings {
	/** The package a part is built in when its page target is not given; none reads no theme. */
	package?: string;
	/** Folders whose TypeScript modules a plan offers as non-visual modules, preferred first. */
	modules: string[];
	/** Page headers the detector cannot tell from their landmarks alone. */
	pageHeaders: PageHeaderRule[];
}
