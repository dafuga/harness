// @harness-uid u_kw7hf3onif
/**
 * Where a shared component stands on the project-wide list: EXISTING once a build passed it (with
 * its pin, the branch and commit that hold it), PLANNED once a plan proposed it and until the one
 * build of its owner passes it, FAIL when that build spent its retry.
 */
export type RegistryStatus = 'EXISTING' | 'PLANNED' | 'FAIL';

/** One shared component of the list, as the shared branch's file or a component's own ref holds it. */
export interface RegistryEntry {
	/** The component's name, as its file is named. */
	component: string;
	/** The component's file, from the repository root: with its package, what names it. */
	target: string;
	/** The files a checkout needs to use it: the component and its test. */
	files: string[];
	/** The page whose plan proposed it and whose build makes it; a tracker item for a seeded one. */
	owner: string;
	status: RegistryStatus;
	/** The pin of an EXISTING component: the branch and the commit that hold its passed files. */
	branch?: string;
	commit?: string;
	/** The hash of the judge that passed it. */
	receipt?: string;
	/** When the entry was written, as an ISO time. */
	at: string;
	/** Other names plans give the same component: a part under one of them is this component. */
	aliases?: string[];
	/** Where a failed build left its evidence. */
	evidence?: string;
	note?: string;
	/** sha256 of the part's crop image, when a plan recorded it. */
	crop?: string;
}

/** An entry as one view of the list gives it: from the file, a ref, or the shared branch's tree. */
export interface RegistryRow extends RegistryEntry {
	from: 'file' | 'ref' | 'tree';
	/** The object a ref held when it was read: what a compare-and-swap write expects to replace. */
	oid?: string;
}

/** What a plan or build says of one component when it writes to the list. */
export interface RegistryClaim {
	component: string;
	target: string;
	files: string[];
	receipt?: string;
	/** The commit that holds the passed files. */
	commit?: string;
	evidence?: string;
	aliases?: string[];
	/** sha256 of the part's crop image, when a plan recorded it. */
	crop?: string;
	note?: string;
}

/** The `registry` settings of `harness.build.json`. */
export interface RegistryConfig {
	remote: string;
	/** The shared branch whose file lists the EXISTING components and whose tree holds them. */
	branch: string;
	file: string;
	/** The ref folder of the PLANNED components, one ref a component. */
	refs: string;
	/** Whether a passed component's files and entry are pushed to the shared branch at once. */
	publish: boolean;
	publishTries: number;
	/** Other branches whose shared components count as existing, such as main. */
	also?: string[];
	/** The package of a page that has no route yet and names none. */
	package?: string;
}

/** What one command run overrides of those settings. */
export interface RegistrySwitches {
	off?: boolean;
	publish?: boolean;
}

/** Where a passed component stands after its build told the list. */
export interface RegistryShared {
	published: boolean;
	branch: string;
	commit: string;
	tries?: number;
}

/** The list as plans and builds reach it; the live one is git, tests use fakes. */
export interface RegistryPort {
	/** Every component of the list; `targets` are also looked for in the shared branches' trees. */
	view(targets?: string[]): Promise<RegistryRow[]>;
	/** Write a component as PLANNED: true when this writer was first, or replaced the row it saw. */
	plan(claim: RegistryClaim, seen?: RegistryRow): Promise<boolean>;
	/** Bring an EXISTING component's files from its pin into this checkout. */
	fetch(row: RegistryEntry): Promise<void>;
	/** Flip a component this build passed to EXISTING, with its pin. */
	passed(claim: RegistryClaim): Promise<RegistryShared>;
	failed(claim: RegistryClaim): Promise<void>;
	/** Remove a PLANNED or failed component's ref if it is still the object that was read. */
	release(seen: RegistryRow): Promise<boolean>;
	/** Add an alias and a registry note to a component without changing its owner or pin. */
	alias?(seen: RegistryRow, alias: string, note: string): Promise<boolean>;
	/** Whether `owner` currently has a live build run; omitted treats the owner as live. */
	ownerLive?(owner: string): Promise<boolean>;
}

/** What a plan says of one part against the list. */
export type SharedMark = 'reuse-existing' | 'reuse-planned' | 'new-shared' | 'page-specific';

/** One part of a plan with its mark, as the plan run's `shared-components.json` keeps it. */
export interface PlanMark {
	part: string;
	mark: SharedMark;
	/** The component the part is, and its file: absent on a page-specific part. */
	component?: string;
	target?: string;
	/** The page that owns the component's one build. */
	owner?: string;
	/** The pin of an existing component when the plan was marked. */
	branch?: string;
	commit?: string;
	/** A layout part drawn behind this page only: taken as it is, never judged at this page's crop. */
	backdrop?: boolean;
}

/** A plan run's marks: every part of the page, and the list they were marked against. */
export interface PlanMarks {
	schemaVersion: 1;
	page: string;
	package: string;
	marks: PlanMark[];
}

/** What a build did with a marked part, kept on the part in the receipt. */
export interface PartRegistry extends Omit<PlanMark, 'part'> {
	/** `reuse`: used as it is; `wait`: its owner has not passed it; `build`: built here; `differs`. */
	state?: 'reuse' | 'wait' | 'build' | 'differs';
	/** True once this build flipped it to EXISTING on the shared branch. */
	published?: boolean;
	/** Why it waits, or why the list was not told. */
	reason?: string;
}

/** What a plan part, a build part and a build's effects each gain from the list. */
export interface MarkedPart {
	registry?: PlanMark;
}
export interface ListedPart {
	registry?: PartRegistry;
}
export interface ListPort {
	registry?: RegistryPort;
}

/** One picture record of a plan run, carrying its image sha256. */
export interface CropPicture {
	name?: string;
	file?: string;
	sha256?: string;
}

/** A plan part as crop matching reads it: its name, optional layout fields, image file, or explicit crop hash. */
export interface CropPlanPart {
	name: string;
	kind?: string;
	id?: string;
	layoutRole?: string;
	source?: string | null;
	designMatch?: string | null;
	backdrop?: boolean;
	variant?: string | null;
	image?: string | null;
	crop?: string;
}

/** CLI options for `harness plan shared`. */
export interface SharedListOptions {
	json?: boolean;
	page?: string;
	alias?: string;
	commit?: string;
	action?: string;
}
