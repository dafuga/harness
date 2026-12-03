// @harness-uid u_kw7hf3onif
import type { ContractRow, DesignBox, PartRows } from '../buildPartRows.types';
import type { BuildPartKind } from '../buildTask.types';
import type { Edges, PageSight, WantedRow } from './partVisibility.types';

/** What the tester must know about the project a part is built in. */
export interface TesterProject {
	/** The package folder, relative to the repository. */
	root: string;
	/** Global stylesheets the app loads on every page, as the package imports them. */
	styles: string[];
	/** Attributes of the page's html element, such as the theme the designs are drawn in. */
	html: string;
}

export interface Viewport {
	width: number;
	height: number;
}

/** One row the built part did not meet: what the contract expects and what the browser saw. */
export interface RowFailure {
	/** The design element id of the row, the example prop of a swapped value, or a planned part's file. */
	row: string;
	check:
		| 'example'
		| 'swap'
		| 'order'
		| 'beside'
		| 'look'
		| 'style'
		| 'surface'
		| 'phone'
		| 'slot'
		| 'render'
		| 'compose'
		| 'scaffold';
	viewport: string;
	expected: string;
	seen: string;
}

/** A row the page shows exactly once, with where it shows it: what position checks compare. */
export interface PlacedRow {
	row: ContractRow;
	edges: Edges;
}

/** The shared tester's verdict on one part. */
export interface PartReport {
	part: string;
	kind: BuildPartKind;
	target: string;
	verdict: 'pass' | 'fail';
	rows: number;
	failures: RowFailure[];
	/** What was not checked, and why. */
	notes: string[];
	/** Built box against design box at the desktop size: recorded, never judged. */
	advisory?: { design: DesignBox; built: DesignBox | null };
	screenshots: string[];
}

export interface PartJudgeInput {
	/** The repository the part was built in. */
	repo: string;
	kind: BuildPartKind;
	target: string;
	rows: PartRows;
	/** Example props given by hand; otherwise the part's own `example` export is used. */
	props?: PartProps;
	/** Folder for screenshots, and the file name stem they share. */
	out: string;
	stem: string;
	/** Library folder Chromium needs on hosts that lack its system libraries. */
	libs?: string;
	/** Why the build wrote no look facts beside the rows; every part then fails on its look. */
	look?: string;
}

export type PartProps = Record<string, unknown>;

export interface RenderedPart {
	head: string;
	body: string;
}

/** Parts loaded as the server renders them, through a Vite server the tester owns. */
export interface PartRenderer {
	project: TesterProject;
	/** The part's component, with the example props it exports from its module script. */
	part(target: string): Promise<{
		example?: PartProps;
		html(props: PartProps): RenderedPart;
	}>;
	/** Markup as a snippet prop, to stand in for a part another part is passed. */
	snippet(html: string): unknown;
	/** The project's global stylesheets as one text, imports resolved. */
	styles(): Promise<string>;
	close(): Promise<void>;
}

/** One render to look at in the browser. */
export interface PartLook {
	html: string;
	viewport: Viewport;
	rows: WantedRow[];
	values: string[];
	/** Where to save the picture; the whole page for sections and pages, else the part alone. */
	shot: string;
	whole: boolean;
	/** Texts that are no row whose look is asked: the ones the design strikes through. */
	loose?: string[];
}

export interface PartPage {
	look(input: PartLook): Promise<PageSight>;
	close(): Promise<void>;
}

export interface PartTools {
	renderer: PartRenderer;
	page: PartPage;
}

/** Render the part with these props at this size, under this picture name, and look at it. */
export type LookAt = (
	props: PartProps,
	view: Viewport,
	name: string,
	values: string[]
) => Promise<PageSight>;

/** One text or number inside example props, with the path that reaches it. */
export interface PropLeaf {
	path: string;
	value: string;
}

/** The flags of the part task check. */
export type CheckFlags = Partial<
	Record<
		| 'part'
		| 'kind'
		| 'target'
		| 'rows'
		| 'hash'
		| 'test'
		| 'props'
		| 'out'
		| 'stem'
		| 'libs'
		| 'scaffold',
		string
	>
> & { selftest?: boolean; uses?: string[] };

/** One example prop value the example render showed, and the marker that replaces it. */
export interface PropMarker {
	path: string;
	value: string;
	marker: string;
}
