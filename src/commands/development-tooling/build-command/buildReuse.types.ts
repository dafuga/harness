// @harness-uid u_kw7hf3onif
/** A registered component a build part may import instead of drawing the same thing again. */
export interface ReuseUnit {
	/** The component's name, as its file is named. */
	name: string;
	/** The alias specifier that resolves from the package; empty for a component of the package itself, imported by relative path. */
	import: string;
	/** The component's file, from the repository root. */
	source: string;
	/** One of the shared kit components the project tells every screen to reuse. */
	kit: boolean;
	/** What the registry says the component is for, in one line. */
	purpose: string;
	/** How the component declares its props, in one line; empty when it takes none. */
	props: string;
}

/** A registry component as the build inventory lists it. */
export interface ReuseCandidate {
	title: string;
	source: string;
	responsibility?: string;
}

/** What a build tells every part about reuse: the list in the brief and the committed full list. */
export interface BuildReuse {
	/** The committed file that lists every component the target's package can import. */
	file: string;
	/** The components a brief names: the shared kit first, then the package's own. */
	units: ReuseUnit[];
}
